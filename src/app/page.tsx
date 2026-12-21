import Link from "next/link";
import { Search } from "lucide-react";
import { AgentChat } from "@/components/agent-chat";
import { ProductCard } from "@/components/product-card";
import { agentsEnabled } from "@/lib/config";
import { currentUser } from "@/lib/session";
import { CATEGORIES, searchProducts } from "@/repositories/products";
import { releaseExpiredOrders } from "@/services/checkout";
import { param, type SearchParams } from "@/lib/search-params";

export const dynamic = "force-dynamic";

export default async function HomePage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const text = param(params.q).slice(0, 100);
  const category = param(params.category);
  // Stock held by unpaid orders whose time ran out is given back before it is shown.
  await releaseExpiredOrders();
  const chosen = (CATEGORIES as readonly string[]).includes(category) ? category : undefined;
  const products = await searchProducts({ text, category: chosen, limit: 24 });

  return (
    <div className="space-y-8">
      <section className="rounded-2xl bg-gradient-to-br from-brand to-teal-500 px-6 py-10 text-white sm:px-10">
        <h1 className="max-w-xl text-3xl font-bold sm:text-4xl">Tell the agent what you need. It shops for you.</h1>
        <p className="mt-3 max-w-xl text-teal-50">
          Search the marketplace, or ask the shopping agent: &ldquo;running shoes under ₦30,000&rdquo;, &ldquo;a gift for my
          mum&rdquo;, &ldquo;add two of those to my cart&rdquo;.
        </p>
        <form action="/" className="mt-6 flex max-w-xl gap-2" role="search">
          <label htmlFor="q" className="sr-only">
            Search products
          </label>
          <input id="q" name="q" defaultValue={text} placeholder="Search products" className="field text-slate-900" />
          {chosen && <input type="hidden" name="category" value={chosen} />}
          <button type="submit" className="btn bg-slate-900 hover:bg-slate-800">
            <Search size={16} aria-hidden /> Search
          </button>
        </form>
      </section>

      <nav aria-label="Categories" className="flex flex-wrap gap-2">
        <Link
          href={text ? `/?q=${encodeURIComponent(text)}` : "/"}
          aria-current={!chosen ? "page" : undefined}
          className={`rounded-full px-4 py-1.5 text-sm ${!chosen ? "bg-brand text-white" : "bg-white ring-1 ring-slate-200 hover:ring-brand"}`}
        >
          All
        </Link>
        {CATEGORIES.map((name) => (
          <Link
            key={name}
            href={`/?category=${name}${text ? `&q=${encodeURIComponent(text)}` : ""}`}
            aria-current={chosen === name ? "page" : undefined}
            className={`rounded-full px-4 py-1.5 text-sm ${chosen === name ? "bg-brand text-white" : "bg-white ring-1 ring-slate-200 hover:ring-brand"}`}
          >
            {name}
          </Link>
        ))}
      </nav>

      <section aria-labelledby="results">
        <h2 id="results" className="mb-4 text-lg font-semibold">
          {text ? `Results for “${text}”` : chosen ? chosen : "Latest products"}
        </h2>
        {products.length === 0 ? (
          <p className="text-slate-500">Nothing matches yet. Try other words, or ask the agent.</p>
        ) : (
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
            {products.map((product) => (
              <ProductCard key={product.id} product={{ ...product, inStock: product.stock > 0 }} />
            ))}
          </div>
        )}
      </section>

      {agentsEnabled() && (
        <AgentChat
          endpoint="/api/agent"
          title="Shopping agent"
          greeting="Hi! Tell me what you're looking for and your budget. I can search, compare and add things to your cart."
          suggestions={["Running shoes under ₦30,000", "A gift for my mum", "What's in my cart?"]}
          signedIn={Boolean(await currentUser())}
        />
      )}
    </div>
  );
}
