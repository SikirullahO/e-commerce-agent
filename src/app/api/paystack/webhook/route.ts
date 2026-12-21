import { NextResponse } from "next/server";
import { confirmPayment } from "@/services/checkout";
import { validWebhookSignature, verifyPayment } from "@/services/paystack";

/**
 * Paystack calls this after a payment, even if the buyer closed the page.
 * The signature proves it came from Paystack; the payment is still checked
 * with Paystack's API before the order is marked paid.
 */
export async function POST(request: Request) {
  const raw = await request.text();
  if (!validWebhookSignature(raw, request.headers.get("x-paystack-signature"))) {
    return NextResponse.json({ error: "Invalid signature." }, { status: 401 });
  }
  let event: { event?: string; data?: { reference?: string } };
  try {
    event = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: "Invalid body." }, { status: 400 });
  }
  if (event.event === "charge.success" && typeof event.data?.reference === "string") {
    try {
      const { outcome } = await confirmPayment(event.data.reference, verifyPayment);
      if (outcome === "mismatch" || outcome === "refund_due") {
        console.error(`Payment ${event.data.reference} needs attention: ${outcome}`);
      }
    } catch (error) {
      // A 500 makes Paystack retry later.
      console.error("Webhook payment check failed", error);
      return NextResponse.json({ error: "Try again." }, { status: 500 });
    }
  }
  return NextResponse.json({ received: true });
}
