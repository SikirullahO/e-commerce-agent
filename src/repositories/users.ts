import "server-only";
import { query } from "@/lib/db";

export interface UserRecord {
  id: string;
  name: string;
  email: string;
  passwordHash: string;
  shopName: string | null;
}

export const findUserByEmail = async (email: string) => {
  const [row] = await query<{ id: string; name: string; email: string; password_hash: string; shop_name: string | null }>(
    "SELECT id, name, email, password_hash, shop_name FROM users WHERE email = $1",
    [email.toLowerCase()],
  );
  return row
    ? ({ id: row.id, name: row.name, email: row.email, passwordHash: row.password_hash, shopName: row.shop_name } as UserRecord)
    : null;
};

/** Null when the email is already registered. */
export const createUser = async (input: { name: string; email: string; passwordHash: string; shopName: string | null }) => {
  const [row] = await query<{ id: string }>(
    `INSERT INTO users (name, email, password_hash, shop_name) VALUES ($1, $2, $3, $4)
     ON CONFLICT (email) DO NOTHING RETURNING id`,
    [input.name, input.email.toLowerCase(), input.passwordHash, input.shopName],
  );
  return row?.id ?? null;
};

export const openShop = async (userId: string, shopName: string) => {
  await query("UPDATE users SET shop_name = $2 WHERE id = $1 AND shop_name IS NULL", [userId, shopName]);
};
