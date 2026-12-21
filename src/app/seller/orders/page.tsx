import type { Metadata } from "next";
import { moveOrderOn } from "@/app/actions/seller";
import { SubmitButton } from "@/components/submit-button";
import { formatNaira, sellerPayout } from "@/lib/money";
import { requireSeller } from "@/lib/session";
import { listSellerOrders, NEXT_FULFILMENT } from "@/repositories/orders";

export const metadata: Metadata = { title: "Shop orders" };

const LABEL = { processing: "To ship", shipped: "Shipped", delivered: "Delivered" } as const;
const ACTION = { processing: "Mark as shipped", shipped: "Mark as delivered" } as const;

export default async function SellerOrdersPage() {
  const seller = await requireSeller();
  const orders = await listSellerOrders(seller.id);

  return (
    <section aria-labelledby="orders-heading" className="space-y-4">
      <h1 id="orders-heading" className="text-lg font-semibold">Paid orders ({orders.length})</h1>
      {orders.length === 0 ? (
        <p className="card p-6 text-sm text-slate-500">No paid orders yet. They appear here as soon as Paystack confirms a payment.</p>
      ) : (
        <ul className="space-y-3">
          {orders.map((order) => {
            const next = NEXT_FULFILMENT[order.fulfilment];
            return (
              <li key={order.orderId} className="card p-4">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h2 className="font-medium">{order.reference}</h2>
                  <span className="rounded bg-slate-100 px-2 py-0.5 text-xs">{LABEL[order.fulfilment]}</span>
                </div>
                <p className="text-xs text-slate-500">
                  Paid {order.paidAt.toLocaleString("en-NG", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Lagos" })} · for{" "}
                  {order.buyerName}, {order.city}, {order.state}
                </p>
                <ul className="mt-2 text-sm">
                  {order.items.map((item, index) => (
                    <li key={index}>
                      {item.quantity} × {item.title} · {formatNaira(item.unitPrice * item.quantity)}
                    </li>
                  ))}
                </ul>
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm">
                    Your payout after 5%: <span className="font-semibold">{formatNaira(sellerPayout(order.gross))}</span>
                  </p>
                  {next && order.fulfilment !== "delivered" && (
                    <form action={moveOrderOn}>
                      <input type="hidden" name="orderId" value={order.orderId} />
                      <input type="hidden" name="from" value={order.fulfilment} />
                      <SubmitButton className="btn py-1.5" pendingText="Saving…">
                        {ACTION[order.fulfilment]}
                      </SubmitButton>
                    </form>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
