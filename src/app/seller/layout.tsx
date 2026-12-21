import Link from "next/link";
import { requireSeller } from "@/lib/session";

const LINKS = [
  { href: "/seller", label: "Overview" },
  { href: "/seller/products", label: "Products" },
  { href: "/seller/orders", label: "Orders" },
];

export default async function SellerLayout({ children }: { children: React.ReactNode }) {
  const seller = await requireSeller();
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm text-slate-500">Seller dashboard</p>
          <p className="text-2xl font-bold">{seller.shopName}</p>
        </div>
        <nav aria-label="Seller" className="flex gap-2">
          {LINKS.map((link) => (
            <Link key={link.href} href={link.href} className="btn-secondary py-1.5">
              {link.label}
            </Link>
          ))}
        </nav>
      </div>
      {children}
    </div>
  );
}
