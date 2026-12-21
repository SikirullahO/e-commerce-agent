import type { Metadata } from "next";
import Link from "next/link";
import { Minus, Plus, Trash2 } from "lucide-react";
import { setCartQuantity } from "@/app/actions/shop";
import { ProductImage } from "@/components/product-image";
import { formatNaira, orderTotals } from "@/lib/money";
import { requireUser } from "@/lib/session";
import { getCart, MAX_PER_LINE } from "@/repositories/cart";
import { releaseExpiredOrders } from "@/services/checkout";
import { CheckoutForm } from "./checkout-form";

export const metadata: Metadata = { title: "Cart" };

const QuantityButton = ({ productId, quantity, label, children }: { productId: string; quantity: number; label: string; children: React.ReactNode }) => (
  <form action={setCartQuantity}>
    <input type="hidden" name="productId" value={productId} />
    <input type="hidden" name="quantity" value={quantity} />
    <button type="submit" aria-label={label} className="rounded-md border border-slate-300 p-1.5 hover:bg-slate-100">
      {children}
    </button>
  </form>
);

export default async function CartPage() {
  const user = await requireUser("/cart");
  await releaseExpiredOrders();
  const lines = await getCart(user.id);
  const ready = lines.filter((line) => line.available);
  const totals = orderTotals(ready);

  if (!lines.length) {
    return (
      <div className="card mx-auto max-w-md p-8 text-center">
        <h1 className="text-xl font-semibold">Your cart is empty</h1>
        <p className="mt-2 text-slate-500">Browse the store or ask the shopping agent to find something for you.</p>
        <Link href="/" className="btn mt-4">
          Start shopping
        </Link>
      </div>
    );
  }

  return (
    <div className="grid gap-8 lg:grid-cols-[1fr_380px]">
      <section aria-labelledby="cart-heading">
        <h1 id="cart-heading" className="mb-4 text-2xl font-bold">
          Your cart
        </h1>
        <ul className="space-y-3">
          {lines.map((line) => (
            <li key={line.productId} className="card flex gap-4 p-3">
              <ProductImage title={line.title} category={line.category} imageUrl={line.imageUrl} className="h-20 w-20 shrink-0 rounded-lg" />
              <div className="flex flex-1 flex-col gap-1">
                <Link href={`/products/${line.slug}`} className="font-medium hover:text-brand">
                  {line.title}
                </Link>
                <p className="text-xs text-slate-500">{line.shopName}</p>
                {!line.available && (
                  <p className="text-sm text-red-600">
                    {line.stock > 0 ? `Only ${line.stock} left: lower the quantity.` : "No longer available."}
                  </p>
                )}
                <div className="mt-auto flex items-center gap-2">
                  <QuantityButton productId={line.productId} quantity={line.quantity - 1} label={`One less ${line.title}`}>
                    <Minus size={14} aria-hidden />
                  </QuantityButton>
                  <span className="w-6 text-center text-sm" aria-label={`Quantity ${line.quantity}`}>
                    {line.quantity}
                  </span>
                  {line.quantity < Math.min(line.stock, MAX_PER_LINE) && (
                    <QuantityButton productId={line.productId} quantity={line.quantity + 1} label={`One more ${line.title}`}>
                      <Plus size={14} aria-hidden />
                    </QuantityButton>
                  )}
                  <QuantityButton productId={line.productId} quantity={0} label={`Remove ${line.title}`}>
                    <Trash2 size={14} aria-hidden />
                  </QuantityButton>
                </div>
              </div>
              <p className="font-semibold">{formatNaira(line.unitPrice * line.quantity)}</p>
            </li>
          ))}
        </ul>
      </section>

      <aside className="card h-fit space-y-4 p-5" aria-labelledby="summary-heading">
        <h2 id="summary-heading" className="text-lg font-semibold">
          Order summary
        </h2>
        <dl className="space-y-1 text-sm">
          <div className="flex justify-between">
            <dt>Items</dt>
            <dd>{formatNaira(totals.subtotal)}</dd>
          </div>
          <div className="flex justify-between">
            <dt>Delivery (₦1,500 per shop)</dt>
            <dd>{formatNaira(totals.shipping)}</dd>
          </div>
          <div className="flex justify-between border-t border-slate-200 pt-2 text-base font-semibold">
            <dt>Total</dt>
            <dd>{formatNaira(totals.total)}</dd>
          </div>
        </dl>
        {ready.length === lines.length ? (
          <CheckoutForm defaultName={user.name} />
        ) : (
          <p className="text-sm text-red-600">Fix the items marked above to check out.</p>
        )}
      </aside>
    </div>
  );
}
