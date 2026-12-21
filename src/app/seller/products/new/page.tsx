import type { Metadata } from "next";
import { ProductForm } from "@/components/product-form";
import { CATEGORIES } from "@/repositories/products";

export const metadata: Metadata = { title: "Add a product" };

export default function NewProductPage() {
  return (
    <div className="space-y-4">
      <h1 className="text-lg font-semibold">Add a product</h1>
      <ProductForm categories={CATEGORIES} />
    </div>
  );
}
