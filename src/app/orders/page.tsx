import type { Metadata } from "next";
import Link from "next/link";
import { formatNaira } from "@/lib/money";
import { requireUser } from "@/lib/session";
import { listBuyerOrders } from "@/repositories/orders";
import { releaseExpiredOrders } from "@/services/checkout";
import { param, type SearchParams } from "@/lib/search-params";

export const metadata: Metadata = { title: "Your orders" };

const BANNERS: Record<string, { text: string; tone: string }> = {
  paid: { text: "Payment confirmed. Thank you! The sellers have your order.", tone: "bg-emerald-50 text-emerald-800" },
  not_paid: { text: "The payment was not completed, so nothing was charged. Your items are still in your cart if you want to try again.", tone: "bg-amber-50 text-amber-900" },
  pending: { text: "We are still waiting for Paystack to confirm your payment. This page will show it once it does.", tone: "bg-amber-50 text-amber-900" },
  refund_due: { text: "Your payment arrived after the items sold out. You will be refunded in full.", tone: "bg-red-50 text-red-800" },
  mismatch: { text: "The payment did not match the order. Contact support with your order reference.", tone: "bg-red-50 text-red-800" },
};

const STATUS: Record<string, string> = {
  pending_payment: "Waiting for payment",
  paid: "Paid",
  expired: "Not paid (expired)",
  cancelled: "Cancelled",
  refund_due: "Refund due",
};

const FULFILMENT: Record<string, string> = { processing: "Being packed", shipped: "On its way", delivered: "Delivered" };

export default async function OrdersPage({ searchParams }: { searchParams: SearchParams }) {
  const user = await requireUser("/orders");
  const payment = param((await searchParams).payment);
  await releaseExpiredOrders();
  const orders = await listBuyerOrders(user.id);
  const banner = Object.hasOwn(BANNERS, payment) ? BANNERS[payment] : undefined;

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Your orders</h1>
      {banner && <p role="status" className={`rounded-lg p-4 text-sm ${banner.tone}`}>{banner.text}</p>}
      {orders.length === 0 ? (
        <p className="text-slate-500">
          No orders yet. <Link href="/" className="text-brand underline">Start shopping</Link>.
        </p>
      ) : (
        <ul className="space-y-4">
          {orders.map((order) => (
            <li key={order.id} className="card p-5">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="font-semibold">{order.reference}</h2>
                <p className="text-sm">
                  <span className="font-medium">{STATUS[order.status] ?? order.status}</span>
                  <span className="text-slate-500"> · {order.createdAt.toLocaleDateString("en-NG", { dateStyle: "medium", timeZone: "Africa/Lagos" })}</span>
                </p>
              </div>
              <ul className="mt-3 space-y-1 text-sm">
                {order.items.map((item, index) => (
                  <li key={index} className="flex justify-between gap-4">
                    <span>
                      {item.quantity} × {item.title} <span className="text-slate-500">from {item.shopName}</span>
                      {order.status === "paid" && <span className="ml-2 rounded bg-slate-100 px-1.5 text-xs">{FULFILMENT[item.fulfilment]}</span>}
                    </span>
                    <span>{formatNaira(item.unitPrice * item.quantity)}</span>
                  </li>
                ))}
              </ul>
              <p className="mt-3 border-t border-slate-100 pt-2 text-right text-sm">
                Delivery {formatNaira(order.shipping)} · <span className="font-semibold">Total {formatNaira(order.total)}</span>
              </p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
