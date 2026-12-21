import type { Metadata } from "next";
import Link from "next/link";
import { Plus } from "lucide-react";
import { toggleProduct } from "@/app/actions/seller";
import { ProductImage } from "@/components/product-image";
import { SubmitButton } from "@/components/submit-button";
import { formatNaira } from "@/lib/money";
import { requireSeller } from "@/lib/session";
import { listSellerProducts } from "@/repositories/products";

export const metadata: Metadata = { title: "Your products" };

export default async function SellerProductsPage() {
  const seller = await requireSeller();
  const products = await listSellerProducts(seller.id);

  return (
    <section aria-labelledby="products-heading" className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 id="products-heading" className="text-lg font-semibold">Products ({products.length})</h1>
        <Link href="/seller/products/new" className="btn">
          <Plus size={16} aria-hidden /> Add product
        </Link>
      </div>
      {products.length === 0 ? (
        <p className="card p-6 text-sm text-slate-500">No products yet. Add your first one: buyers and the shopping agent will find it straight away.</p>
      ) : (
        <ul className="space-y-2">
          {products.map((product) => (
            <li key={product.id} className="card flex flex-wrap items-center gap-4 p-3">
              <ProductImage title={product.title} category={product.category} imageUrl={product.imageUrl} className="h-14 w-14 rounded-lg" />
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{product.title}</p>
                <p className="text-xs text-slate-500">
                  {product.category} · {formatNaira(product.price)} ·{" "}
                  <span className={product.stock === 0 ? "font-medium text-red-600" : ""}>{product.stock} in stock</span>
                  {!product.active && " · hidden from buyers"}
                </p>
              </div>
              {product.active && (
                <Link href={`/products/${product.slug}`} className="text-sm text-brand underline">View</Link>
              )}
              <Link href={`/seller/products/${product.id}`} className="btn-secondary py-1.5">Edit</Link>
              <form action={toggleProduct}>
                <input type="hidden" name="productId" value={product.id} />
                <input type="hidden" name="active" value={String(!product.active)} />
                <SubmitButton className="btn-secondary py-1.5" pendingText="Saving…">
                  {product.active ? "Hide" : "List again"}
                </SubmitButton>
              </form>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
