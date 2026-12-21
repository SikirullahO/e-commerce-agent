import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthForm } from "@/components/auth-form";
import { currentUser } from "@/lib/session";
import { param, type SearchParams } from "@/lib/search-params";

export const metadata: Metadata = { title: "Create an account" };

export default async function SignUpPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const next = param(params.next) || "/";
  const seller = param(params.seller);
  if (await currentUser()) redirect("/");
  return <AuthForm mode="signup" next={next} seller={seller === "1"} />;
}
