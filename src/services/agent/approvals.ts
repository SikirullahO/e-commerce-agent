import "server-only";
import type { SessionUser } from "@/lib/session";
import { addMessages, claimApproval, finishApproval, recordEvent } from "@/repositories/agent-store";
import { executeAction } from "./actions";

export type DecisionOutcome =
  | { ok: true; status: "done" | "failed" | "rejected" | "expired"; message: string; cartChanged: boolean }
  | { ok: false; status: number; error: string };

/**
 * The human in the loop: the user approves or declines one change an agent
 * proposed. Only the user it was proposed to can answer, once, before it
 * expires; an approved change runs with that user's own rights.
 */
export const decide = async (user: SessionUser, approvalId: string, decision: "approve" | "decline"): Promise<DecisionOutcome> => {
  const claimed = await claimApproval(approvalId, user.id, decision === "approve" ? "approved" : "rejected");
  if (!claimed) return { ok: false, status: 404, error: "This request was already answered, or is not yours." };

  const note = async (status: string, message: string) => {
    await recordEvent({ userId: user.id, sessionId: claimed.sessionId, kind: `approval_${status}`, tool: claimed.action, details: { approvalId } });
    // The conversation records the outcome, so the agent knows it next time.
    // Hidden in the chat window, where the card itself shows the outcome.
    await addMessages(claimed.sessionId, [{ role: "assistant", content: `[${claimed.summary}: ${message}]`, meta: { note: true } }]);
  };

  if (claimed.status === "expired") {
    await note("expired", "expired before it was approved");
    return { ok: true, status: "expired", message: "This request expired. Ask the assistant again.", cartChanged: false };
  }
  if (claimed.status === "rejected") {
    await note("rejected", "declined");
    return { ok: true, status: "rejected", message: "Declined. Nothing was changed.", cartChanged: false };
  }

  let outcome;
  try {
    outcome = await executeAction(claimed.action, claimed.payload, user);
  } catch (error) {
    console.error(`Approved action ${claimed.action} failed`, error);
    outcome = { ok: false, message: "That could not be done. Nothing was changed." };
  }
  await finishApproval(claimed.id, outcome.ok ? "done" : "failed", outcome.message);
  await note(outcome.ok ? "done" : "failed", outcome.message);
  return { ok: true, status: outcome.ok ? "done" : "failed", message: outcome.message, cartChanged: Boolean(outcome.cartChanged) };
};
