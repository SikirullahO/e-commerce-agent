import { NextResponse } from "next/server";
import { config } from "@/lib/config";
import { confirmPayment } from "@/services/checkout";
import { verifyPayment } from "@/services/paystack";

/**
 * Paystack sends the buyer back here. The reference in the address only
 * says which order to check: Paystack's API decides whether it was paid.
 */
export async function GET(request: Request) {
  const reference = new URL(request.url).searchParams.get("reference") ?? "";
  const to = (status: string) => NextResponse.redirect(`${config.appUrl}/orders?payment=${status}`);
  if (!/^SA-[A-Z0-9-]{6,40}$/.test(reference)) return to("unknown");
  try {
    const { outcome } = await confirmPayment(reference, verifyPayment);
    return to(outcome === "already_paid" ? "paid" : outcome);
  } catch (error) {
    console.error("Payment check failed", error);
    return to("pending");
  }
}
