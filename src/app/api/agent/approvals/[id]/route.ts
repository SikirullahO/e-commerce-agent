import { NextResponse } from "next/server";
import { z } from "zod";
import { fromThisSite, jsonError } from "@/lib/http";
import { currentUser } from "@/lib/session";
import { decide } from "@/services/agent/approvals";

const bodySchema = z.object({ decision: z.enum(["approve", "decline"]) });

/** The user's answer to a change an agent proposed. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!fromThisSite(request)) return jsonError(403, "Requests must come from this site.");
  const user = await currentUser();
  if (!user) return jsonError(401, "Sign in first.");
  const { id } = await params;
  const body = bodySchema.safeParse(await request.json().catch(() => null));
  if (!z.string().uuid().safeParse(id).success || !body.success) return jsonError(400, "Invalid request.");

  const outcome = await decide(user, id, body.data.decision);
  if (!outcome.ok) return jsonError(outcome.status, outcome.error);
  return NextResponse.json({ status: outcome.status, message: outcome.message, cartChanged: outcome.cartChanged });
}
