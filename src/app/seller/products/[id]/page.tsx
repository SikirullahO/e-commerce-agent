import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";
import { ProductForm } from "@/components/product-form";
import { requireSeller } from "@/lib/session";
import { CATEGORIES, getSellerProduct } from "@/repositories/products";

export const metadata: Metadata = { title: "Edit product" };

export default async function EditProductPage({ params }: { params: Promise<{ id: string }> }) {
  const seller = await requireSeller();
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) notFound();
  // Another seller's product id finds nothing here.
  const product = await getSellerProduct(seller.id, id);
  if (!product) notFound();

  return (
    <div className="space-y-4">
      <h1 className="text-lg font-semibold">Edit product</h1>
      <ProductForm categories={CATEGORIES} product={product} />
    </div>
  );
}
