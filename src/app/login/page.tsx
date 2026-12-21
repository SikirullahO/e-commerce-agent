import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthForm } from "@/components/auth-form";
import { currentUser } from "@/lib/session";
import { param, type SearchParams } from "@/lib/search-params";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: { searchParams: SearchParams }) {
  const next = param((await searchParams).next) || "/";
  if (await currentUser()) redirect("/");
  // The demo accounts are public on purpose, so visitors can try both sides.
  const demoPassword = process.env.SEED_DEMO_PASSWORD?.trim();
  return (
    <div className="space-y-4">
      <AuthForm mode="signin" next={next} />
      {demoPassword && (
        <div className="mx-auto max-w-sm rounded-lg bg-brand-light p-4 text-sm text-slate-800">
          <p className="font-medium">Try the demo</p>
          <p>Shopper: shopper@example.com</p>
          <p>Seller: seller@example.com</p>
          <p>
            Password: <code>{demoPassword}</code>
          </p>
        </div>
      )}
    </div>
  );
}
