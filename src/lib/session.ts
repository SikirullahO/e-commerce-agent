import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { config } from "./config";
import { query } from "./db";

const COOKIE = "sa_session";
const SESSION_DAYS = 30;

export interface SessionUser {
  id: string;
  name: string;
  email: string;
  shopName: string | null;
}

// Only the hash is stored: a leaked sessions table cannot be used to sign in.
const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

export const startSession = async (userId: string) => {
  const token = randomBytes(32).toString("base64url");
  const expires = new Date(Date.now() + SESSION_DAYS * 86_400_000);
  await query("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, $3)", [
    hashToken(token),
    userId,
    expires,
  ]);
  (await cookies()).set(COOKIE, token, {
    httpOnly: true,
    secure: config.production,
    sameSite: "lax",
    path: "/",
    expires,
  });
};

export const endSession = async () => {
  const store = await cookies();
  const token = store.get(COOKIE)?.value;
  if (token) await query("DELETE FROM sessions WHERE token_hash = $1", [hashToken(token)]);
  store.delete(COOKIE);
};

/** The signed-in user, or null. Cached for the length of one request. */
export const currentUser = cache(async (): Promise<SessionUser | null> => {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token || token.length > 100) return null;
  const [row] = await query<{ id: string; name: string; email: string; shop_name: string | null }>(
    `SELECT u.id, u.name, u.email, u.shop_name
       FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = $1 AND s.expires_at > now()`,
    [hashToken(token)],
  );
  return row ? { id: row.id, name: row.name, email: row.email, shopName: row.shop_name } : null;
});

export const requireUser = async (next = "/") => {
  const user = await currentUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(next)}`);
  return user;
};

export const requireSeller = async () => {
  const user = await requireUser("/seller");
  if (!user.shopName) redirect("/start-selling");
  return user;
};
