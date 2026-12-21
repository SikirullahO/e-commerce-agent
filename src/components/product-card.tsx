import Link from "next/link";
import { formatNaira } from "@/lib/money";
import { ProductImage } from "./product-image";

export interface CardProduct {
  slug: string;
  title: string;
  price: number;
  category: string;
  imageUrl: string | null;
  shopName: string;
  inStock: boolean;
}

export function ProductCard({ product }: { product: CardProduct }) {
  return (
    <Link href={`/products/${product.slug}`} className="card group flex flex-col overflow-hidden transition hover:shadow-md">
      <ProductImage title={product.title} category={product.category} imageUrl={product.imageUrl} className="aspect-square w-full" />
      <div className="flex flex-1 flex-col gap-1 p-3">
        <h3 className="line-clamp-2 text-sm font-medium group-hover:text-brand">{product.title}</h3>
        <p className="text-xs text-slate-500">{product.shopName}</p>
        <p className="mt-auto pt-1 font-semibold">{formatNaira(product.price)}</p>
        {!product.inStock && <p className="text-xs font-medium text-red-600">Out of stock</p>}
      </div>
    </Link>
  );
}
