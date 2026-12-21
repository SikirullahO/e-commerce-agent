import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AddToCart } from "@/components/add-to-cart";
import { ProductImage } from "@/components/product-image";
import { formatNaira } from "@/lib/money";
import { getProductBySlug } from "@/repositories/products";
import { releaseExpiredOrders } from "@/services/checkout";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const product = await getProductBySlug((await params).slug);
  return { title: product?.title ?? "Product not found" };
}

export default async function ProductPage({ params }: Props) {
  const { slug } = await params;
  await releaseExpiredOrders();
  const product = await getProductBySlug(slug);
  if (!product) notFound();

  return (
    <article className="grid gap-8 md:grid-cols-2">
      <ProductImage
        title={product.title}
        category={product.category}
        imageUrl={product.imageUrl}
        className="aspect-square w-full rounded-2xl"
      />
      <div className="space-y-4">
        <p className="text-sm text-slate-500">
          {product.category} · sold by <span className="font-medium text-slate-700">{product.shopName}</span>
        </p>
        <h1 className="text-2xl font-bold">{product.title}</h1>
        <p className="text-2xl font-semibold text-brand">{formatNaira(product.price)}</p>
        <p className="text-sm text-slate-600">
          {product.stock > 0 ? `${product.stock} in stock` : "Out of stock"} · Delivery ₦1,500 per shop
        </p>
        <AddToCart productId={product.id} returnTo={`/products/${product.slug}`} disabled={product.stock === 0} />
        {product.description && <p className="whitespace-pre-line leading-relaxed text-slate-700">{product.description}</p>}
      </div>
    </article>
  );
}
