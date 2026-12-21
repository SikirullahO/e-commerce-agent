"use client";

import { useActionState } from "react";
import { ShoppingCart } from "lucide-react";
import { addToCart, type CartActionState } from "@/app/actions/shop";
import { SubmitButton } from "./submit-button";

export function AddToCart({ productId, returnTo, disabled }: { productId: string; returnTo: string; disabled?: boolean }) {
  const [state, action] = useActionState<CartActionState, FormData>(addToCart, {});
  if (disabled) {
    return (
      <button type="button" className="btn" disabled>
        Out of stock
      </button>
    );
  }
  return (
    <form action={action} className="flex flex-col gap-2">
      <input type="hidden" name="productId" value={productId} />
      <input type="hidden" name="returnTo" value={returnTo} />
      <SubmitButton pendingText="Adding…">
        <ShoppingCart size={16} aria-hidden /> Add to cart
      </SubmitButton>
      <p role="status" className={`text-sm ${state.error ? "text-red-600" : "text-emerald-700"}`}>
        {state.error ?? state.message}
      </p>
    </form>
  );
}
