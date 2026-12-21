import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { config } from "@/lib/config";

const BASE = "https://api.paystack.co";

const secret = () => {
  if (!config.paystackSecretKey) throw new Error("Set PAYSTACK_SECRET_KEY to take payments.");
  return config.paystackSecretKey;
};

const call = async <T>(path: string, init?: RequestInit): Promise<T> => {
  const response = await fetch(`${BASE}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${secret()}`, "Content-Type": "application/json" },
    signal: AbortSignal.timeout(15_000),
    cache: "no-store",
  });
  const body = (await response.json().catch(() => null)) as { status?: boolean; message?: string; data?: T } | null;
  if (!response.ok || !body?.status || !body.data) {
    throw new Error(`Paystack ${path.split("/")[2]} failed (${response.status}): ${body?.message ?? "no response"}`);
  }
  return body.data;
};

/** Starts a payment and returns the Paystack page to send the buyer to. */
export const initializePayment = async (input: { email: string; amount: number; reference: string; callbackUrl: string }) => {
  const data = await call<{ authorization_url: string }>("/transaction/initialize", {
    method: "POST",
    body: JSON.stringify({
      email: input.email,
      amount: input.amount,
      currency: "NGN",
      reference: input.reference,
      callback_url: input.callbackUrl,
    }),
  });
  return data.authorization_url;
};

export interface VerifiedPayment {
  status: string;
  amount: number;
  currency: string;
  reference: string;
}

/** Asks Paystack itself what happened: the buyer's browser is never trusted. */
export const verifyPayment = async (reference: string): Promise<VerifiedPayment> => {
  const data = await call<VerifiedPayment>(`/transaction/verify/${encodeURIComponent(reference)}`);
  return { status: data.status, amount: data.amount, currency: data.currency, reference: data.reference };
};

/** Paystack signs each webhook body with HMAC-SHA512 of the secret key. */
export const validWebhookSignature = (rawBody: string, signature: string | null, key = config.paystackSecretKey) => {
  if (!signature || !key) return false;
  const expected = Buffer.from(createHmac("sha512", key).update(rawBody).digest("hex"));
  const given = Buffer.from(signature);
  return expected.length === given.length && timingSafeEqual(expected, given);
};
