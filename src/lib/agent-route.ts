import "server-only";
import { NextResponse } from "next/server";
import { agentsEnabled } from "@/lib/config";
import { fromThisSite, jsonError } from "@/lib/http";
import { currentUser } from "@/lib/session";
import type { AgentName } from "@/repositories/agent-store";
import { chat, chatRequestSchema } from "@/services/agent/chat";
import { openConversation } from "@/services/agent/conversation";

/** The HTTP side of both agents: same-site, signed-in, valid body; the rest is in chat(). */
export const handleAgentRequest = async (request: Request, agent: AgentName) => {
  if (!fromThisSite(request)) return jsonError(403, "Requests must come from this site.");
  if (!agentsEnabled()) return jsonError(503, "The assistant is switched off on this site.");
  const user = await currentUser();
  if (!user) return jsonError(401, "Sign in to chat with the assistant.");

  const parsed = chatRequestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return jsonError(400, parsed.error.issues[0]?.message ?? "Invalid request.");

  const outcome = await chat({ agent, user, sessionId: parsed.data.sessionId, message: parsed.data.message });
  if (!outcome.ok) return jsonError(outcome.status, outcome.error);
  return NextResponse.json({
    sessionId: outcome.sessionId,
    reply: outcome.reply,
    products: outcome.products,
    approvals: outcome.approvals,
  });
};

/** The user's latest conversation with the agent, so the chat survives leaving the page. */
export const handleAgentHistory = async (agent: AgentName) => {
  if (!agentsEnabled()) return jsonError(503, "The assistant is switched off on this site.");
  const user = await currentUser();
  if (!user) return jsonError(401, "Sign in to chat with the assistant.");
  const outcome = await openConversation(user, agent);
  if (!outcome.ok) return jsonError(outcome.status, outcome.error);
  return NextResponse.json(
    { sessionId: outcome.sessionId, messages: outcome.messages },
    { headers: { "Cache-Control": "private, no-store" } },
  );
};
