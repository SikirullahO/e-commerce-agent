import "server-only";
import { query } from "@/lib/db";

export type Fulfilment = "processing" | "shipped" | "delivered";
export const NEXT_FULFILMENT: Record<Fulfilment, Fulfilment | null> = {
  processing: "shipped",
  shipped: "delivered",
  delivered: null,
};

export interface OrderItem {
  title: string;
  unitPrice: number;
  quantity: number;
  sellerId: string;
  shopName: string;
  fulfilment: Fulfilment;
}

export interface BuyerOrder {
  id: string;
  reference: string;
  status: string;
  subtotal: number;
  shipping: number;
  total: number;
  createdAt: Date;
  items: OrderItem[];
}

interface ItemRow {
  order_id: string;
  title: string;
  unit_price: number;
  quantity: number;
  seller_id: string;
  shop_name: string;
  fulfilment: Fulfilment;
}

const itemsFor = async (orderIds: string[]) => {
  if (!orderIds.length) return new Map<string, OrderItem[]>();
  const rows = await query<ItemRow>(
    `SELECT i.order_id, i.title, i.unit_price, i.quantity, i.seller_id, u.shop_name, i.fulfilment
       FROM order_items i JOIN users u ON u.id = i.seller_id
      WHERE i.order_id = ANY($1::uuid[]) ORDER BY u.shop_name, i.title`,
    [orderIds],
  );
  const map = new Map<string, OrderItem[]>();
  for (const row of rows) {
    const list = map.get(row.order_id) ?? [];
    list.push({
      title: row.title,
      unitPrice: row.unit_price,
      quantity: row.quantity,
      sellerId: row.seller_id,
      shopName: row.shop_name,
      fulfilment: row.fulfilment,
    });
    map.set(row.order_id, list);
  }
  return map;
};

/** The buyer's own orders, newest first; items are loaded in one query, not one per order. */
export const listBuyerOrders = async (buyerId: string): Promise<BuyerOrder[]> => {
  const orders = await query<{ id: string; reference: string; status: string; subtotal: number; shipping: number; total: number; created_at: Date }>(
    `SELECT id, reference, status, subtotal, shipping, total, created_at FROM orders
      WHERE buyer_id = $1 ORDER BY created_at DESC LIMIT 50`,
    [buyerId],
  );
  const items = await itemsFor(orders.map((order) => order.id));
  return orders.map((order) => ({
    id: order.id,
    reference: order.reference,
    status: order.status,
    subtotal: order.subtotal,
    shipping: order.shipping,
    total: order.total,
    createdAt: order.created_at,
    items: items.get(order.id) ?? [],
  }));
};

export interface SellerOrder {
  orderId: string;
  reference: string;
  paidAt: Date;
  buyerName: string;
  city: string;
  state: string;
  items: { title: string; quantity: number; unitPrice: number }[];
  gross: number;
  fulfilment: Fulfilment;
}

/**
 * Paid orders with the seller's own items only; other sellers' items stay
 * hidden. Limited by whole orders, so none is cut off part-way.
 * `toShip` lists orders still to be shipped, oldest first.
 */
export const listSellerOrders = async (sellerId: string, options: { toShip?: boolean; limit?: number } = {}): Promise<SellerOrder[]> => {
  const toShip = options.toShip ?? false;
  // A fixed choice between two constants, never user input.
  const direction = toShip ? "ASC" : "DESC";
  const rows = await query<{
    order_id: string;
    reference: string;
    paid_at: Date;
    full_name: string;
    city: string;
    state: string;
    title: string;
    quantity: number;
    unit_price: number;
    fulfilment: Fulfilment;
  }>(
    `WITH picked AS (
       SELECT o.id, o.paid_at FROM orders o
        WHERE o.status = 'paid'
          AND EXISTS (SELECT 1 FROM order_items i
                       WHERE i.order_id = o.id AND i.seller_id = $1 AND (NOT $2 OR i.fulfilment = 'processing'))
        ORDER BY o.paid_at ${direction}, o.id
        LIMIT $3)
     SELECT o.id AS order_id, o.reference, o.paid_at, o.full_name, o.city, o.state,
            i.title, i.quantity, i.unit_price, i.fulfilment
       FROM picked JOIN orders o ON o.id = picked.id
       JOIN order_items i ON i.order_id = o.id AND i.seller_id = $1
      ORDER BY picked.paid_at ${direction}, o.id, i.title`,
    [sellerId, toShip, options.limit ?? 200],
  );
  const orders = new Map<string, SellerOrder>();
  for (const row of rows) {
    const order = orders.get(row.order_id) ?? {
      orderId: row.order_id,
      reference: row.reference,
      paidAt: row.paid_at,
      buyerName: row.full_name,
      city: row.city,
      state: row.state,
      items: [],
      gross: 0,
      fulfilment: row.fulfilment,
    };
    order.items.push({ title: row.title, quantity: row.quantity, unitPrice: row.unit_price });
    order.gross += row.unit_price * row.quantity;
    orders.set(row.order_id, order);
  }
  return [...orders.values()];
};

/** How many paid orders still have the seller's items waiting to ship. */
export const countOrdersToShip = async (sellerId: string) => {
  const [row] = await query<{ count: number }>(
    `SELECT count(DISTINCT i.order_id)::int AS count FROM order_items i JOIN orders o ON o.id = i.order_id
      WHERE i.seller_id = $1 AND o.status = 'paid' AND i.fulfilment = 'processing'`,
    [sellerId],
  );
  return row.count;
};

/** Moves the seller's items in a paid order one step on. False if there was nothing to move. */
export const advanceFulfilment = async (sellerId: string, orderId: string, from: Fulfilment) => {
  const to = NEXT_FULFILMENT[from];
  if (!to) return false;
  const rows = await query(
    `UPDATE order_items i SET fulfilment = $4
       FROM orders o
      WHERE o.id = i.order_id AND o.status = 'paid'
        AND i.order_id = $1 AND i.seller_id = $2 AND i.fulfilment = $3
      RETURNING i.id`,
    [orderId, sellerId, from, to],
  );
  return rows.length > 0;
};

export interface SalesSummary {
  days: number;
  orders: number;
  unitsSold: number;
  gross: number;
  toShip: number;
  topProducts: { title: string; units: number; gross: number }[];
}

/** Paid sales over the last `days` days, for the dashboard and the business agent. */
export const salesSummary = async (sellerId: string, days: number): Promise<SalesSummary> => {
  const [totals] = await query<{ orders: number; units: number | null; gross: number | null }>(
    `SELECT count(DISTINCT o.id) AS orders, sum(i.quantity) AS units, sum(i.quantity * i.unit_price) AS gross
       FROM order_items i JOIN orders o ON o.id = i.order_id
      WHERE i.seller_id = $1 AND o.status = 'paid' AND o.paid_at > now() - make_interval(days => $2)`,
    [sellerId, days],
  );
  const [toShip] = await query<{ count: number }>(
    `SELECT count(DISTINCT i.order_id) AS count FROM order_items i JOIN orders o ON o.id = i.order_id
      WHERE i.seller_id = $1 AND o.status = 'paid' AND i.fulfilment = 'processing'`,
    [sellerId],
  );
  const top = await query<{ title: string; units: number; gross: number }>(
    `SELECT i.title, sum(i.quantity) AS units, sum(i.quantity * i.unit_price) AS gross
       FROM order_items i JOIN orders o ON o.id = i.order_id
      WHERE i.seller_id = $1 AND o.status = 'paid' AND o.paid_at > now() - make_interval(days => $2)
      GROUP BY i.title ORDER BY units DESC, gross DESC LIMIT 5`,
    [sellerId, days],
  );
  return {
    days,
    orders: totals?.orders ?? 0,
    unitsSold: totals?.units ?? 0,
    gross: totals?.gross ?? 0,
    toShip: toShip?.count ?? 0,
    topProducts: top,
  };
};
