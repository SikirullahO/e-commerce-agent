"use client";

import { useActionState } from "react";
import Link from "next/link";
import { saveProduct, type ProductFormState } from "@/app/actions/seller";

export interface EditableProduct {
  id: string;
  title: string;
  description: string;
  category: string;
  price: number;
  stock: number;
  imageUrl: string | null;
}

export function ProductForm({ categories, product }: { categories: readonly string[]; product?: EditableProduct }) {
  const [state, action, pending] = useActionState<ProductFormState, FormData>(saveProduct, {});
  // After a sale during editing, the form adopts the new stock as its starting point.
  const loadedStock = state.stock ?? product?.stock ?? 0;
  // What the seller typed, after an error; otherwise the product as saved.
  const value = (field: string, saved: string | undefined) => state.values?.[field] ?? saved;
  return (
    <form key={state.attempt ?? 0} action={action} className="card max-w-2xl space-y-4 p-6">
      {product && <input type="hidden" name="productId" value={product.id} />}
      {product && <input type="hidden" name="loadedStock" value={loadedStock} />}
      <div>
        <label htmlFor="title" className="label">Title</label>
        <input id="title" name="title" required minLength={3} maxLength={120} defaultValue={value("title", product?.title)} className="field" />
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <div>
          <label htmlFor="category" className="label">Category</label>
          <select id="category" name="category" required defaultValue={value("category", product?.category ?? "")} className="field">
            <option value="" disabled>Choose</option>
            {categories.map((category) => (
              <option key={category} value={category}>{category}</option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="price" className="label">Price (₦)</label>
          <input
            id="price"
            name="price"
            required
            inputMode="decimal"
            placeholder="12500"
            defaultValue={value("price", product ? String(product.price / 100) : "")}
            className="field"
          />
        </div>
        <div>
          <label htmlFor="stock" className="label">Stock</label>
          <input
            id="stock"
            name="stock"
            type="number"
            required
            min={0}
            max={100000}
            step={1}
            defaultValue={value("stock", String(product ? loadedStock : 1))}
            className="field"
          />
        </div>
      </div>
      <div>
        <label htmlFor="imageUrl" className="label">
          Image address <span className="font-normal text-slate-500">(optional, https://…)</span>
        </label>
        <input id="imageUrl" name="imageUrl" type="url" maxLength={500} defaultValue={value("imageUrl", product?.imageUrl ?? "")} className="field" />
      </div>
      <div>
        <label htmlFor="description" className="label">Description</label>
        <textarea id="description" name="description" rows={6} maxLength={2000} defaultValue={value("description", product?.description)} className="field" />
        <p className="mt-1 text-xs text-slate-500">The shopping agent reads this to recommend your product, so say what it is good for.</p>
      </div>
      {state.error && <p role="alert" className="text-sm text-red-600">{state.error}</p>}
      <div className="flex gap-2">
        <button type="submit" className="btn" disabled={pending}>
          {pending ? "Saving…" : product ? "Save changes" : "Add product"}
        </button>
        <Link href="/seller/products" className="btn-secondary">Cancel</Link>
      </div>
    </form>
  );
}
