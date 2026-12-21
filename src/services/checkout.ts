import "server-only";
import { randomBytes, randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { query, withTransaction } from "@/lib/db";
import { orderTotals } from "@/lib/money";
import type { VerifiedPayment } from "./paystack";

/*
 * Lock order, everywhere: order rows first, then product rows in id order,
 * each in a single statement. Two transactions taking locks in the same order
 * cannot deadlock.
 */

/** How long an unpaid order holds its stock. */
export const HOLD_MINUTES = 30;

export interface DeliveryAddress {
  fullName: string;
  phone: string;
  address: string;
  city: string;
  state: string;
}

export type CheckoutResult =
  | { ok: true; orderId: string; reference: string; total: number }
  | { ok: false; reason: "empty" | "unavailable"; titles?: string[] };

const lockProducts = (db: PoolClient, productIds: string[]) =>
  db.query<{ id: string; stock: number; active: boolean }>(
    "SELECT id, stock, active FROM products WHERE id = ANY($1::uuid[]) ORDER BY id FOR UPDATE",
    [productIds],
  );

const itemsOf = async (db: PoolClient, orderIds: string[]) =>
  (
    await db.query<{ product_id: string | null; quantity: number }>(
      "SELECT product_id, quantity FROM order_items WHERE order_id = ANY($1::uuid[])",
      [orderIds],
    )
  ).rows;

/** Gives back the stock the orders hold. The caller has locked the orders and their products. */
const restoreStock = async (db: PoolClient, orderIds: string[]) => {
  await db.query(
    `UPDATE products p SET stock = p.stock + held.quantity
       FROM (SELECT product_id, sum(quantity)::int AS quantity FROM order_items
              WHERE order_id = ANY($1::uuid[]) AND product_id IS NOT NULL GROUP BY product_id) held
      WHERE p.id = held.product_id`,
    [orderIds],
  );
};

const productIdsOf = (items: { product_id: string | null }[]) =>
  [...new Set(items.map((item) => item.product_id).filter((id): id is string => Boolean(id)))];

/** Cancels or expires orders and gives back their stock. Orders must already be locked. */
const endOrders = async (db: PoolClient, orderIds: string[], status: "cancelled" | "expired") => {
  if (!orderIds.length) return;
  await lockProducts(db, productIdsOf(await itemsOf(db, orderIds)));
  await db.query("UPDATE orders SET status = $2 WHERE id = ANY($1::uuid[])", [orderIds, status]);
  await restoreStock(db, orderIds);
};

/**
 * Gives back the stock of unpaid orders whose hold ran out. Cheap when there
 * is nothing to do, so pages that show stock call it first.
 */
export const releaseExpiredOrders = async () => {
  const [due] = await query("SELECT 1 FROM orders WHERE status = 'pending_payment' AND expires_at < now() LIMIT 1");
  if (!due) return 0;
  return withTransaction(async (db) => {
    const expired = (
      await db.query<{ id: string }>(
        `SELECT id FROM orders WHERE status = 'pending_payment' AND expires_at < now()
          ORDER BY id FOR UPDATE SKIP LOCKED`,
      )
    ).rows.map((row) => row.id);
    await endOrders(db, expired, "expired");
    return expired.length;
  });
};

/**
 * Turns the buyer's cart into an unpaid order. The stock is taken now, under
 * row locks, so two buyers cannot both buy the last item; it comes back if
 * the order is not paid within HOLD_MINUTES. The cart is kept until the
 * payment is confirmed, so an abandoned payment loses nothing.
 */
export const createPendingOrder = async (buyerId: string, delivery: DeliveryAddress): Promise<CheckoutResult> => {
  await releaseExpiredOrders();
  return withTransaction<CheckoutResult>(async (db) => {
    // One checkout at a time per buyer: a second one waits here, then replaces the first.
    await db.query("SELECT 1 FROM users WHERE id = $1 FOR UPDATE", [buyerId]);
    // A new checkout replaces the buyer's unpaid one.
    const replaced = (
      await db.query<{ id: string }>(
        `SELECT id FROM orders WHERE buyer_id = $1 AND status = 'pending_payment'
          ORDER BY id FOR UPDATE`,
        [buyerId],
      )
    ).rows;
    const cart = (
      await db.query<{ product_id: string; quantity: number; seller_id: string; title: string; price: number }>(
        `SELECT c.product_id, c.quantity, p.seller_id, p.title, p.price
           FROM cart_items c JOIN products p ON p.id = c.product_id
          WHERE c.user_id = $1 ORDER BY p.id`,
        [buyerId],
      )
    ).rows;
    if (!cart.length) return { ok: false, reason: "empty" };

    const replacedIds = replaced.map((order) => order.id);
    const heldItems = await itemsOf(db, replacedIds);
    // One locking pass over every product this touches.
    const locked = await lockProducts(db, [...new Set([...productIdsOf(heldItems), ...cart.map((line) => line.product_id)])]);
    if (replacedIds.length) {
      await db.query("UPDATE orders SET status = 'cancelled' WHERE id = ANY($1::uuid[])", [replacedIds]);
      await restoreStock(db, replacedIds);
    }

    // Stock as it is now, after the replaced order gave its share back.
    const held = new Map<string, number>();
    for (const item of heldItems) if (item.product_id) held.set(item.product_id, (held.get(item.product_id) ?? 0) + item.quantity);
    const stock = new Map(locked.rows.map((row) => [row.id, { stock: row.stock + (held.get(row.id) ?? 0), active: row.active }]));
    const short = cart.filter((line) => {
      const product = stock.get(line.product_id);
      return !product?.active || product.stock < line.quantity;
    });
    // Throwing rolls everything back: the replaced order keeps its hold.
    if (short.length) throw new UnavailableError(short.map((line) => line.title));

    const totals = orderTotals(cart.map((line) => ({ sellerId: line.seller_id, unitPrice: line.price, quantity: line.quantity })));
    const reference = `SA-${Date.now().toString(36).toUpperCase()}-${randomBytes(4).toString("hex").toUpperCase()}`;
    // Every checkout since the buyer's last payment shares a group, expired ones
    // included: a Paystack page left open still pays into it, and only one
    // payment of the group is kept.
    const [latest] = (
      await db.query<{ checkout_group: string; settled: boolean }>(
        `SELECT o.checkout_group,
                EXISTS (SELECT 1 FROM orders g WHERE g.checkout_group = o.checkout_group AND g.status = 'paid') AS settled
           FROM orders o WHERE o.buyer_id = $1 ORDER BY o.created_at DESC, o.id DESC LIMIT 1`,
        [buyerId],
      )
    ).rows;
    const group = latest && !latest.settled ? latest.checkout_group : randomUUID();
    const order = (
      await db.query<{ id: string }>(
        `INSERT INTO orders (buyer_id, reference, status, checkout_group, subtotal, shipping, total,
                             full_name, phone, address, city, state, expires_at)
         VALUES ($1, $2, 'pending_payment', $3, $4, $5, $6, $7, $8, $9, $10, $11, now() + make_interval(mins => $12))
         RETURNING id`,
        [buyerId, reference, group, totals.subtotal, totals.shipping, totals.total, delivery.fullName, delivery.phone,
          delivery.address, delivery.city, delivery.state, HOLD_MINUTES],
      )
    ).rows[0];
    for (const line of cart) {
      await db.query(
        `INSERT INTO order_items (order_id, product_id, seller_id, title, unit_price, quantity)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [order.id, line.product_id, line.seller_id, line.title, line.price, line.quantity],
      );
      await db.query("UPDATE products SET stock = stock - $2 WHERE id = $1", [line.product_id, line.quantity]);
    }
    return { ok: true, orderId: order.id, reference, total: totals.total };
  }).catch((error) => {
    if (error instanceof UnavailableError) return { ok: false as const, reason: "unavailable" as const, titles: error.titles };
    throw error;
  });
};

/** Thrown inside the checkout transaction so it rolls back as a whole. */
class UnavailableError extends Error {
  constructor(readonly titles: string[]) {
    super("unavailable");
  }
}

/** When Paystack could not start the payment: give the stock back. */
export const cancelPendingOrder = async (orderId: string) =>
  withTransaction(async (db) => {
    const pending = (
      await db.query<{ id: string }>("SELECT id FROM orders WHERE id = $1 AND status = 'pending_payment' FOR UPDATE", [orderId])
    ).rows;
    await endOrders(db, pending.map((row) => row.id), "cancelled");
  });

export type PaymentOutcome = "paid" | "already_paid" | "refund_due" | "not_paid" | "mismatch" | "unknown_order";

/**
 * Records a payment once Paystack has confirmed it. Called from the return
 * page and the webhook, possibly both at once, and possibly for an older
 * checkout of the same cart paid in another tab. The whole checkout group is
 * locked, so only one order of it is ever kept as paid; any second payment
 * is marked refund_due.
 */
export const confirmPayment = async (
  reference: string,
  verify: (reference: string) => Promise<VerifiedPayment>,
): Promise<{ outcome: PaymentOutcome; orderId?: string }> => {
  const [order] = await query<{ id: string; status: string }>("SELECT id, status FROM orders WHERE reference = $1", [reference]);
  if (!order) return { outcome: "unknown_order" };
  if (order.status === "paid") return { outcome: "already_paid", orderId: order.id };
  if (order.status === "refund_due") return { outcome: "refund_due", orderId: order.id };

  const payment = await verify(reference);
  if (payment.status !== "success") return { outcome: "not_paid", orderId: order.id };

  return withTransaction(async (db) => {
    const group = (
      await db.query<{ id: string; reference: string; buyer_id: string; status: string; total: number; currency: string }>(
        `SELECT id, reference, buyer_id, status, total, currency FROM orders
          WHERE checkout_group = (SELECT checkout_group FROM orders WHERE reference = $1)
          ORDER BY id FOR UPDATE`,
        [reference],
      )
    ).rows;
    const target = group.find((row) => row.reference === reference)!;
    if (target.status === "paid") return { outcome: "already_paid" as const, orderId: target.id };
    if (target.status === "refund_due") return { outcome: "refund_due" as const, orderId: target.id };
    if (payment.reference !== reference || payment.amount !== target.total || payment.currency !== target.currency) {
      return { outcome: "mismatch" as const, orderId: target.id };
    }

    const refund = async () => {
      await db.query("UPDATE orders SET status = 'refund_due', paid_at = now() WHERE id = $1", [target.id]);
      return { outcome: "refund_due" as const, orderId: target.id };
    };
    // Another checkout of this cart was already paid: this is a second payment.
    if (group.some((row) => row.id !== target.id && row.status === "paid")) return refund();

    // Other unpaid checkouts of this cart are no longer needed.
    const others = group.filter((row) => row.id !== target.id && row.status === "pending_payment").map((row) => row.id);
    const targetItems = await itemsOf(db, [target.id]);
    await lockProducts(db, productIdsOf([...targetItems, ...(await itemsOf(db, others))]));
    if (others.length) {
      await db.query("UPDATE orders SET status = 'cancelled' WHERE id = ANY($1::uuid[])", [others]);
      await restoreStock(db, others);
    }

    if (target.status !== "pending_payment") {
      // Paid after its hold ended: take the stock again if it is still there.
      const current = await db.query<{ id: string; stock: number }>(
        "SELECT id, stock FROM products WHERE id = ANY($1::uuid[])",
        [productIdsOf(targetItems)],
      );
      const stock = new Map(current.rows.map((row) => [row.id, row.stock]));
      const available = targetItems.every((item) => item.product_id && (stock.get(item.product_id) ?? 0) >= item.quantity);
      if (!available) return refund();
      for (const item of targetItems) {
        await db.query("UPDATE products SET stock = stock - $2 WHERE id = $1", [item.product_id, item.quantity]);
      }
    }

    await db.query("UPDATE orders SET status = 'paid', paid_at = now() WHERE id = $1", [target.id]);
    // What was bought leaves the buyer's cart; anything added since stays.
    await db.query(
      `DELETE FROM cart_items c USING order_items oi
        WHERE c.user_id = $1 AND oi.order_id = $2 AND oi.product_id = c.product_id AND c.quantity <= oi.quantity`,
      [target.buyer_id, target.id],
    );
    await db.query(
      `UPDATE cart_items c SET quantity = c.quantity - oi.quantity FROM order_items oi
        WHERE c.user_id = $1 AND oi.order_id = $2 AND oi.product_id = c.product_id`,
      [target.buyer_id, target.id],
    );
    return { outcome: "paid" as const, orderId: target.id };
  });
};
