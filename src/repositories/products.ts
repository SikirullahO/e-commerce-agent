import "server-only";
import { randomBytes } from "node:crypto";
import { query, type Queryable } from "@/lib/db";

export const CATEGORIES = ["Fashion", "Electronics", "Home", "Beauty", "Groceries", "Sports"] as const;
export type Category = (typeof CATEGORIES)[number];

export interface Product {
  id: string;
  sellerId: string;
  shopName: string;
  slug: string;
  title: string;
  description: string;
  category: string;
  price: number;
  stock: number;
  imageUrl: string | null;
  active: boolean;
}

interface ProductRow {
  id: string;
  seller_id: string;
  shop_name: string;
  slug: string;
  title: string;
  description: string;
  category: string;
  price: number;
  stock: number;
  image_url: string | null;
  active: boolean;
}

const COLUMNS = `p.id, p.seller_id, u.shop_name, p.slug, p.title, p.description, p.category,
  p.price, p.stock, p.image_url, p.active`;

const toProduct = (row: ProductRow): Product => ({
  id: row.id,
  sellerId: row.seller_id,
  shopName: row.shop_name,
  slug: row.slug,
  title: row.title,
  description: row.description,
  category: row.category,
  price: row.price,
  stock: row.stock,
  imageUrl: row.image_url,
  active: row.active,
});

export interface ProductSearch {
  text?: string;
  category?: string;
  maxPrice?: number;
  inStockOnly?: boolean;
  limit?: number;
}

/** Active products, best text match first (or newest when there is no text). */
export const searchProducts = async ({ text, category, maxPrice, inStockOnly, limit = 24 }: ProductSearch) => {
  const params: unknown[] = [];
  const where = ["p.active"];
  let rank = "p.created_at";
  if (text?.trim()) {
    params.push(text.trim());
    where.push(`p.search @@ websearch_to_tsquery('english', $${params.length})`);
    rank = `ts_rank(p.search, websearch_to_tsquery('english', $${params.length}))`;
  }
  if (category) {
    params.push(category);
    where.push(`p.category = $${params.length}`);
  }
  if (maxPrice) {
    params.push(maxPrice);
    where.push(`p.price <= $${params.length}`);
  }
  if (inStockOnly) where.push("p.stock > 0");
  params.push(Math.min(Math.max(limit, 1), 48));
  const rows = await query<ProductRow>(
    `SELECT ${COLUMNS} FROM products p JOIN users u ON u.id = p.seller_id
      WHERE ${where.join(" AND ")}
      ORDER BY ${rank} DESC, p.id
      LIMIT $${params.length}`,
    params,
  );
  return rows.map(toProduct);
};

export const getProductBySlug = async (slug: string) => {
  const [row] = await query<ProductRow>(
    `SELECT ${COLUMNS} FROM products p JOIN users u ON u.id = p.seller_id WHERE p.slug = $1 AND p.active`,
    [slug],
  );
  return row ? toProduct(row) : null;
};

export const getActiveProduct = async (id: string, db?: Queryable) => {
  const [row] = await query<ProductRow>(
    `SELECT ${COLUMNS} FROM products p JOIN users u ON u.id = p.seller_id WHERE p.id = $1 AND p.active`,
    [id],
    db,
  );
  return row ? toProduct(row) : null;
};

export const listSellerProducts = async (sellerId: string) =>
  (
    await query<ProductRow>(
      `SELECT ${COLUMNS} FROM products p JOIN users u ON u.id = p.seller_id
        WHERE p.seller_id = $1 ORDER BY p.created_at DESC`,
      [sellerId],
    )
  ).map(toProduct);

/** Only the seller's own product: another seller's id finds nothing. */
export const getSellerProduct = async (sellerId: string, productId: string) => {
  const [row] = await query<ProductRow>(
    `SELECT ${COLUMNS} FROM products p JOIN users u ON u.id = p.seller_id
      WHERE p.id = $1 AND p.seller_id = $2`,
    [productId, sellerId],
  );
  return row ? toProduct(row) : null;
};

export interface ProductInput {
  title: string;
  description: string;
  category: string;
  price: number;
  stock: number;
  imageUrl: string | null;
}

const slugify = (title: string) =>
  `${title
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60) || "product"}-${randomBytes(3).toString("hex")}`;

export const createProduct = async (sellerId: string, input: ProductInput) => {
  const [row] = await query<{ id: string; slug: string }>(
    `INSERT INTO products (seller_id, slug, title, description, category, price, stock, image_url)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id, slug`,
    [sellerId, slugify(input.title), input.title, input.description, input.category, input.price, input.stock, input.imageUrl],
  );
  return row;
};

export type UpdateResult = "updated" | "not_found" | { stockChangedTo: number };

/**
 * Saves the seller's edits. The slug stays, so links already shared keep
 * working. `loadedStock` is the stock the form showed: an untouched stock
 * field keeps today's stock (sales since then are not undone), and a changed
 * one is refused if the stock moved meanwhile.
 */
export const updateProduct = async (
  sellerId: string,
  productId: string,
  input: ProductInput,
  loadedStock: number,
): Promise<UpdateResult> => {
  const rows = await query(
    `UPDATE products SET title = $3, description = $4, category = $5, price = $6,
            stock = CASE WHEN $7::int = $9::int THEN stock ELSE $7::int END,
            image_url = $8, updated_at = now()
      WHERE id = $1 AND seller_id = $2 AND ($7::int = $9::int OR stock = $9::int)
      RETURNING id`,
    [productId, sellerId, input.title, input.description, input.category, input.price, input.stock, input.imageUrl, loadedStock],
  );
  if (rows.length === 1) return "updated";
  const [current] = await query<{ stock: number }>("SELECT stock FROM products WHERE id = $1 AND seller_id = $2", [productId, sellerId]);
  return current ? { stockChangedTo: current.stock } : "not_found";
};

export const setProductActive = async (sellerId: string, productId: string, active: boolean) => {
  const rows = await query(
    "UPDATE products SET active = $3, updated_at = now() WHERE id = $1 AND seller_id = $2 RETURNING id",
    [productId, sellerId, active],
  );
  return rows.length === 1;
};

/** For an approved agent proposal: the price only. False if it is not the seller's product. */
export const setProductPrice = async (sellerId: string, productId: string, price: number) =>
  (
    await query("UPDATE products SET price = $3, updated_at = now() WHERE id = $1 AND seller_id = $2 RETURNING id", [
      productId,
      sellerId,
      price,
    ])
  ).length === 1;

/**
 * For an approved agent proposal: sets the stock only if it is still what the
 * seller saw when approving, so sales in between are not overwritten.
 */
export const setProductStockIf = async (sellerId: string, productId: string, stock: number, expected: number) => {
  const updated = await query(
    "UPDATE products SET stock = $3, updated_at = now() WHERE id = $1 AND seller_id = $2 AND stock = $4 RETURNING id",
    [productId, sellerId, stock, expected],
  );
  if (updated.length) return "updated" as const;
  const [current] = await query<{ stock: number }>("SELECT stock FROM products WHERE id = $1 AND seller_id = $2", [productId, sellerId]);
  return current ? { stockChangedTo: current.stock } : ("not_found" as const);
};
