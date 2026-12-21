import "server-only";
import { query, type Queryable, withTransaction } from "@/lib/db";

export const MAX_PER_LINE = 20;

/**
 * Stock this buyer's own unpaid order is holding. It counts as available to
 * them, since checking out again releases that order first.
 */
const OWN_HOLD = `(SELECT coalesce(sum(i.quantity), 0)::int FROM order_items i JOIN orders o ON o.id = i.order_id
   WHERE o.buyer_id = $1 AND o.status = 'pending_payment' AND i.product_id = p.id)`;

export interface CartLine {
  productId: string;
  slug: string;
  title: string;
  imageUrl: string | null;
  category: string;
  sellerId: string;
  shopName: string;
  unitPrice: number;
  quantity: number;
  stock: number;
  /** False when the product was withdrawn or sold out since it was added. */
  available: boolean;
}

export const getCart = async (userId: string, db?: Queryable): Promise<CartLine[]> => {
  const rows = await query<{
    product_id: string;
    slug: string;
    title: string;
    image_url: string | null;
    category: string;
    seller_id: string;
    shop_name: string;
    price: number;
    quantity: number;
    stock: number;
    active: boolean;
  }>(
    `SELECT c.product_id, p.slug, p.title, p.image_url, p.category, p.seller_id, u.shop_name,
            p.price, c.quantity, p.stock + ${OWN_HOLD} AS stock, p.active
       FROM cart_items c
       JOIN products p ON p.id = c.product_id
       JOIN users u ON u.id = p.seller_id
      WHERE c.user_id = $1
      ORDER BY c.added_at`,
    [userId],
    db,
  );
  return rows.map((row) => ({
    productId: row.product_id,
    slug: row.slug,
    title: row.title,
    imageUrl: row.image_url,
    category: row.category,
    sellerId: row.seller_id,
    shopName: row.shop_name,
    unitPrice: row.price,
    quantity: row.quantity,
    stock: row.stock,
    available: row.active && row.stock >= row.quantity,
  }));
};

export type CartChange =
  | { ok: true; quantity: number; previous: number; capped: boolean }
  | { ok: false; reason: "not_found" | "out_of_stock" };

/**
 * Adds `delta` (or sets `quantity`) for an active product, capped at the
 * stock and at MAX_PER_LINE; `capped` says the shopper got less than asked.
 * A result of 0 removes the line. Removing always works, even for a product
 * that was withdrawn since.
 */
export const changeCartLine = async (
  userId: string,
  productId: string,
  change: { delta: number } | { quantity: number },
): Promise<CartChange> =>
  withTransaction(async (db) => {
    // One cart change at a time per user, so two adds at once both count.
    await db.query("SELECT 1 FROM users WHERE id = $1 FOR UPDATE", [userId]);
    const current = (
      await db.query<{ quantity: number }>("SELECT quantity FROM cart_items WHERE user_id = $1 AND product_id = $2", [userId, productId])
    ).rows[0];
    const previous = current?.quantity ?? 0;
    const wanted = "delta" in change ? previous + change.delta : change.quantity;
    const remove = () => db.query("DELETE FROM cart_items WHERE user_id = $1 AND product_id = $2", [userId, productId]);
    if (wanted <= 0) {
      await remove();
      return { ok: true, quantity: 0, previous, capped: false };
    }

    const product = (
      await db.query<{ stock: number }>(`SELECT p.stock + ${OWN_HOLD} AS stock FROM products p WHERE p.id = $2 AND p.active`, [
        userId,
        productId,
      ])
    ).rows[0];
    if (!product) return { ok: false, reason: "not_found" };
    const quantity = Math.min(wanted, product.stock, MAX_PER_LINE);
    if (quantity <= 0) {
      await remove();
      return { ok: false, reason: "out_of_stock" };
    }
    await db.query(
      `INSERT INTO cart_items (user_id, product_id, quantity) VALUES ($1, $2, $3)
       ON CONFLICT (user_id, product_id) DO UPDATE SET quantity = EXCLUDED.quantity`,
      [userId, productId, quantity],
    );
    return { ok: true, quantity, previous, capped: quantity < wanted };
  });

export const cartCount = async (userId: string) => {
  const [row] = await query<{ count: number | null }>(
    "SELECT sum(quantity) AS count FROM cart_items WHERE user_id = $1",
    [userId],
  );
  return row?.count ?? 0;
};
