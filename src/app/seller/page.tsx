import type { Metadata } from "next";
import Link from "next/link";
import { AgentChat } from "@/components/agent-chat";
import { agentsEnabled } from "@/lib/config";
import { formatNaira, sellerPayout } from "@/lib/money";
import { requireSeller } from "@/lib/session";
import { salesSummary } from "@/repositories/orders";
import { listSellerProducts } from "@/repositories/products";

export const metadata: Metadata = { title: "Seller dashboard" };

const LOW_STOCK = 5;

export default async function SellerOverview() {
  const seller = await requireSeller();
  const [summary, products] = await Promise.all([salesSummary(seller.id, 30), listSellerProducts(seller.id)]);
  const lowStock = products.filter((product) => product.active && product.stock <= LOW_STOCK);

  const tiles = [
    { label: "Revenue, last 30 days", value: formatNaira(summary.gross) },
    { label: "Your payout after 5%", value: formatNaira(sellerPayout(summary.gross)) },
    { label: "Paid orders", value: String(summary.orders) },
    { label: "Waiting to ship", value: String(summary.toShip), href: "/seller/orders" },
  ];

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_400px]">
      <div className="space-y-6">
        <section aria-label="Last 30 days" className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {tiles.map((tile) => (
            <div key={tile.label} className="card p-4">
              <p className="text-xs text-slate-500">{tile.label}</p>
              <p className="mt-1 text-xl font-semibold">
                {tile.href ? <Link href={tile.href} className="hover:text-brand">{tile.value}</Link> : tile.value}
              </p>
            </div>
          ))}
        </section>

        <section className="card p-5" aria-labelledby="best-heading">
          <h2 id="best-heading" className="font-semibold">Best sellers, last 30 days</h2>
          {summary.topProducts.length === 0 ? (
            <p className="mt-2 text-sm text-slate-500">No sales yet. Share your products, or check that they are in stock.</p>
          ) : (
            <table className="mt-3 w-full text-sm">
              <thead className="text-left text-slate-500">
                <tr>
                  <th scope="col" className="pb-2 font-medium">Product</th>
                  <th scope="col" className="pb-2 text-right font-medium">Units</th>
                  <th scope="col" className="pb-2 text-right font-medium">Revenue</th>
                </tr>
              </thead>
              <tbody>
                {summary.topProducts.map((product) => (
                  <tr key={product.title} className="border-t border-slate-100">
                    <td className="py-2">{product.title}</td>
                    <td className="py-2 text-right">{product.units}</td>
                    <td className="py-2 text-right">{formatNaira(product.gross)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        <section className="card p-5" aria-labelledby="stock-heading">
          <h2 id="stock-heading" className="font-semibold">Running low ({LOW_STOCK} or fewer)</h2>
          {lowStock.length === 0 ? (
            <p className="mt-2 text-sm text-slate-500">Everything listed is well stocked.</p>
          ) : (
            <ul className="mt-2 space-y-1 text-sm">
              {lowStock.map((product) => (
                <li key={product.id} className="flex justify-between">
                  <Link href={`/seller/products/${product.id}`} className="hover:text-brand">{product.title}</Link>
                  <span className={product.stock === 0 ? "font-medium text-red-600" : ""}>{product.stock} left</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {agentsEnabled() ? (
        <AgentChat
          endpoint="/api/seller-agent"
          title="Business assistant"
          greeting={`Hello! Ask me about ${seller.shopName}'s sales, stock or orders. I can also prepare price, stock and listing changes for you to approve.`}
          suggestions={["How did I do this week?", "What is running low?", "Restock the smart watch to 20"]}
          signedIn
          floating={false}
        />
      ) : (
        <p className="card p-5 text-sm text-slate-500">The business assistant is switched off on this site.</p>
      )}
    </div>
  );
}
