"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { echo, type Echo } from "@/lib/form-values";
import { DUMMY_HASH, hashPassword, verifyPassword } from "@/lib/password";
import { clientIpFrom } from "@/lib/http";
import { safeNext } from "@/lib/safe-next";
import { hit } from "@/lib/rate-limit";
import { currentUser, endSession, startSession } from "@/lib/session";
import { createUser, findUserByEmail, openShop } from "@/repositories/users";

export interface FormState extends Echo {
  error?: string;
}

// Passwords are never sent back to the page.
const SIGN_UP_FIELDS = ["name", "email", "shopName"] as const;
const SIGN_IN_FIELDS = ["email"] as const;

const ipKey = async () => clientIpFrom(await headers());

const signUpSchema = z.object({
  name: z.string().trim().min(1, "Enter your name.").max(80),
  email: z.string().trim().toLowerCase().email("Enter a valid email address.").max(200),
  password: z.string().min(8, "Use at least 8 characters for your password.").max(200),
  shopName: z
    .string()
    .trim()
    .max(60)
    .transform((value) => value || null)
    .refine((value) => value === null || value.length >= 2, "A shop name needs at least 2 characters."),
});

export async function signUp(state: FormState, form: FormData): Promise<FormState> {
  const failed = (error: string) => ({ error, ...echo(state, form, SIGN_UP_FIELDS) });
  const parsed = signUpSchema.safeParse({
    name: form.get("name"),
    email: form.get("email"),
    password: form.get("password"),
    shopName: form.get("shopName") ?? "",
  });
  if (!parsed.success) return failed(parsed.error.issues[0].message);
  if (!(await hit(`signup:${await ipKey()}`, 10, 3_600))) return failed("Too many sign-ups from here. Try again later.");

  const id = await createUser({ ...parsed.data, passwordHash: await hashPassword(parsed.data.password) });
  if (!id) return failed("That email already has an account. Sign in instead.");
  await startSession(id);
  redirect(parsed.data.shopName ? "/seller" : safeNext(form.get("next")));
}

export async function signIn(state: FormState, form: FormData): Promise<FormState> {
  const failed = (error: string) => ({ error, ...echo(state, form, SIGN_IN_FIELDS) });
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const password = String(form.get("password") ?? "");
  if (!email || !password) return failed("Enter your email and password.");
  // Per account and per address, so neither one guess-list nor one machine can hammer sign-in.
  const allowed = (await hit(`signin:email:${email}`, 10, 900)) && (await hit(`signin:ip:${await ipKey()}`, 30, 900));
  if (!allowed) return failed("Too many attempts. Wait 15 minutes and try again.");

  const user = await findUserByEmail(email);
  const valid = await verifyPassword(password, user?.passwordHash ?? DUMMY_HASH);
  if (!user || !valid) return failed("That email and password do not match.");
  await startSession(user.id);
  redirect(safeNext(form.get("next")));
}

export async function signOut() {
  await endSession();
  redirect("/");
}

const shopSchema = z.string().trim().min(2, "A shop name needs at least 2 characters.").max(60);

export async function startSelling(_state: FormState, form: FormData): Promise<FormState> {
  const user = await currentUser();
  if (!user) redirect("/login?next=/start-selling");
  const parsed = shopSchema.safeParse(form.get("shopName"));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  await openShop(user.id, parsed.data);
  redirect("/seller");
}
