"use client";

import { useActionState } from "react";
import Link from "next/link";
import { signIn, signUp, type FormState } from "@/app/actions/auth";
import { SubmitButton } from "./submit-button";

export function AuthForm({ mode, next, seller }: { mode: "signin" | "signup"; next: string; seller?: boolean }) {
  const [state, action] = useActionState<FormState, FormData>(mode === "signin" ? signIn : signUp, {});
  const signingUp = mode === "signup";

  return (
    <form key={state.attempt ?? 0} action={action} className="card mx-auto max-w-sm space-y-4 p-6">
      <h1 className="text-xl font-bold">{signingUp ? (seller ? "Open your shop" : "Create your account") : "Sign in"}</h1>
      <input type="hidden" name="next" value={next} />
      {signingUp && (
        <div>
          <label htmlFor="name" className="label">Your name</label>
          <input id="name" name="name" required maxLength={80} autoComplete="name" defaultValue={state.values?.name} className="field" />
        </div>
      )}
      <div>
        <label htmlFor="email" className="label">Email</label>
        <input id="email" name="email" type="email" required autoComplete="email" defaultValue={state.values?.email} className="field" />
      </div>
      <div>
        <label htmlFor="password" className="label">Password</label>
        <input
          id="password"
          name="password"
          type="password"
          required
          minLength={signingUp ? 8 : undefined}
          autoComplete={signingUp ? "new-password" : "current-password"}
          className="field"
        />
        {signingUp && <p className="mt-1 text-xs text-slate-500">At least 8 characters.</p>}
      </div>
      {signingUp && (
        <div>
          <label htmlFor="shopName" className="label">
            Shop name {seller ? "" : <span className="font-normal text-slate-500">(only if you want to sell)</span>}
          </label>
          <input id="shopName" name="shopName" required={seller} maxLength={60} defaultValue={state.values?.shopName} className="field" />
        </div>
      )}
      {state.error && <p role="alert" className="text-sm text-red-600">{state.error}</p>}
      <SubmitButton className="btn w-full" pendingText={signingUp ? "Creating…" : "Signing in…"}>
        {signingUp ? "Create account" : "Sign in"}
      </SubmitButton>
      <p className="text-center text-sm text-slate-600">
        {signingUp ? (
          <>Already have an account? <Link href={`/login?next=${encodeURIComponent(next)}`} className="text-brand underline">Sign in</Link></>
        ) : (
          <>New here? <Link href={`/signup?next=${encodeURIComponent(next)}`} className="text-brand underline">Create an account</Link></>
        )}
      </p>
    </form>
  );
}
