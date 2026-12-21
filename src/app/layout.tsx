import type { Metadata } from "next";
import Link from "next/link";
import { LogOut, Package, ShoppingCart, Store } from "lucide-react";
import { signOut } from "@/app/actions/auth";
import { paystackTestMode } from "@/lib/config";
import { currentUser } from "@/lib/session";
import { cartCount } from "@/repositories/cart";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "ShopAgent: shop with an AI agent", template: "%s · ShopAgent" },
  description: "A Nigerian marketplace where an AI agent finds products and fills your cart, with Paystack checkout.",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const user = await currentUser();
  const items = user ? await cartCount(user.id) : 0;

  return (
    <html lang="en">
      <body className="flex min-h-screen flex-col">
        {paystackTestMode() && (
          <p className="bg-amber-100 px-4 py-1.5 text-center text-xs text-amber-900">
            Demo store: payments run in Paystack test mode. Pay with card 4084 0840 8408 4081, any future date, CVV 408. No real money moves.
          </p>
        )}
        <header className="border-b border-slate-200 bg-white">
          <nav aria-label="Main" className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-5 gap-y-2 px-4 py-3">
            <Link href="/" className="mr-auto text-xl font-bold text-brand">
              ShopAgent
            </Link>
            {user?.shopName ? (
              <Link href="/seller" className="flex items-center gap-1 text-sm hover:text-brand">
                <Store size={16} aria-hidden /> My shop
              </Link>
            ) : (
              <Link href={user ? "/start-selling" : "/signup?seller=1"} className="text-sm hover:text-brand">
                Sell on ShopAgent
              </Link>
            )}
            {user && (
              <Link href="/orders" className="flex items-center gap-1 text-sm hover:text-brand">
                <Package size={16} aria-hidden /> Orders
              </Link>
            )}
            <Link href="/cart" className="flex items-center gap-1 text-sm hover:text-brand">
              <ShoppingCart size={16} aria-hidden /> Cart
              {items > 0 && (
                <span className="rounded-full bg-brand px-1.5 text-xs font-semibold text-white">
                  {items}
                  <span className="sr-only"> items</span>
                </span>
              )}
            </Link>
            {user ? (
              <form action={signOut}>
                <button type="submit" className="flex items-center gap-1 text-sm text-slate-600 hover:text-brand">
                  <LogOut size={16} aria-hidden /> Sign out
                </button>
              </form>
            ) : (
              <Link href="/login" className="btn py-1.5">
                Sign in
              </Link>
            )}
          </nav>
        </header>
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8">{children}</main>
        <footer className="border-t border-slate-200 bg-white py-6 text-center text-xs text-slate-500">
          ShopAgent · a demo marketplace with AI agents · Prices in naira · Delivery ₦1,500 per shop
        </footer>
      </body>
    </html>
  );
}
