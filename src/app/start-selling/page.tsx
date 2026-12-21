"use client";

import { useActionState } from "react";
import { startSelling, type FormState } from "@/app/actions/auth";
import { SubmitButton } from "@/components/submit-button";

export default function StartSellingPage() {
  const [state, action] = useActionState<FormState, FormData>(startSelling, {});
  return (
    <form action={action} className="card mx-auto max-w-sm space-y-4 p-6">
      <h1 className="text-xl font-bold">Open your shop</h1>
      <p className="text-sm text-slate-600">
        List products, get paid through Paystack, and ask the business assistant how your shop is doing. ShopAgent keeps a 5%
        commission on sales.
      </p>
      <div>
        <label htmlFor="shopName" className="label">Shop name</label>
        <input id="shopName" name="shopName" required minLength={2} maxLength={60} className="field" />
      </div>
      {state.error && <p role="alert" className="text-sm text-red-600">{state.error}</p>}
      <SubmitButton className="btn w-full" pendingText="Opening…">Open shop</SubmitButton>
    </form>
  );
}
