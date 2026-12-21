import "server-only";
import type { SessionUser } from "@/lib/session";
import { type AgentName, approvalsByIds, latestSession, loadConversation, type StoredApproval } from "@/repositories/agent-store";

/** Messages shown when a conversation is opened again. */
export const SHOWN_MESSAGES = 60;

export interface ShownApproval {
  id: string;
  summary: string;
  expiresAt: string;
  /** Absent while it can still be answered. */
  state?: "sending" | "done" | "failed" | "rejected" | "expired";
  result?: string;
}

export interface ShownMessage {
  role: "user" | "assistant";
  content: string;
  products?: unknown[];
  approvals?: ShownApproval[];
}

const shown = (approval: StoredApproval, now: Date): ShownApproval => {
  const base = { id: approval.id, summary: approval.summary, expiresAt: approval.expiresAt.toISOString() };
  switch (approval.status) {
    case "pending":
      return approval.expiresAt > now ? base : { ...base, state: "expired", result: "This request expired. Ask the assistant again." };
    case "expired":
      return { ...base, state: "expired", result: "This request expired. Ask the assistant again." };
    case "approved":
      return { ...base, state: "sending", result: "Being applied…" };
    case "rejected":
      return { ...base, state: "rejected", result: "Declined. Nothing was changed." };
    default:
      return { ...base, state: approval.status, result: approval.result ?? "" };
  }
};

/**
 * The user's latest conversation with an agent, as it was shown: replies with
 * their product links, and approval cards as they stand now.
 */
export const openConversation = async (
  user: SessionUser,
  agent: AgentName,
): Promise<{ ok: true; sessionId: string | null; messages: ShownMessage[] } | { ok: false; status: number; error: string }> => {
  if (agent === "seller" && !user.shopName) return { ok: false, status: 403, error: "Open a shop to use the business assistant." };
  const sessionId = await latestSession(user.id, agent);
  if (!sessionId) return { ok: true, sessionId: null, messages: [] };

  const rows = (await loadConversation(sessionId, SHOWN_MESSAGES)).filter((row) => !row.meta?.note);
  const approvals = new Map(
    (await approvalsByIds(user.id, rows.flatMap((row) => row.meta?.approvalIds ?? []))).map((approval) => [approval.id, approval]),
  );
  const now = new Date();
  const messages = rows.map((row): ShownMessage => {
    const cards = (row.meta?.approvalIds ?? []).flatMap((id) => {
      const approval = approvals.get(id);
      return approval ? [shown(approval, now)] : [];
    });
    return {
      role: row.role,
      content: row.content,
      ...(row.meta?.products?.length ? { products: row.meta.products } : {}),
      ...(cards.length ? { approvals: cards } : {}),
    };
  });
  return { ok: true, sessionId, messages };
};
