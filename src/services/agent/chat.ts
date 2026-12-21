import "server-only";
import { z } from "zod";
import { config } from "@/lib/config";
import { hit } from "@/lib/rate-limit";
import type { SessionUser } from "@/lib/session";
import {
  addMessages,
  type AgentName,
  createApproval,
  createSession,
  expireApprovals,
  loadHistory,
  ownsSession,
  pruneOldSessions,
  recordEvent,
  recordRun,
  tokensToday,
} from "@/repositories/agent-store";
import { listMemory } from "@/repositories/memory";
import { looksLikeInjection, redactSensitive } from "./guards";
import { memoryPrompt } from "./memory";
import { type Complete, openAiComplete } from "./llm";
import { type AgentTool, type Proposal, runAgent } from "./runner";
import { type SellerContext, sellerSystemPrompt, sellerTools } from "./seller-agent";
import { type ShopperContext, shoppingSystemPrompt, shoppingTools } from "./shopping-agent";

export const MAX_MESSAGE_LENGTH = 1_000;
/** Earlier turns given to the model with each new message. */
export const HISTORY_MESSAGES = 12;
/** Product links shown under one reply. */
export const PRODUCTS_SHOWN = 3;

export const chatRequestSchema = z.object({
  sessionId: z.string().uuid().nullish(),
  message: z
    .string()
    .trim()
    .min(1, "Type a message first.")
    .max(MAX_MESSAGE_LENGTH, `Keep messages under ${MAX_MESSAGE_LENGTH.toLocaleString("en")} characters.`),
});

export type ChatOutcome =
  | { ok: true; sessionId: string; reply: string; products: unknown[]; approvals: Proposal[] }
  | { ok: false; status: number; error: string };

/**
 * One message to an agent, with every check in order: who is asking, is the
 * conversation theirs, is the message safe to pass on, and is there budget
 * left. Then the agent runs, and everything it did is recorded.
 */
export const chat = async (input: {
  agent: AgentName;
  user: SessionUser;
  sessionId?: string | null;
  message: string;
  complete?: Complete;
}): Promise<ChatOutcome> => {
  const { agent, user } = input;
  const audit = (kind: string, sessionId: string | null, details?: Record<string, unknown>, tool?: string) =>
    recordEvent({ userId: user.id, sessionId, kind, tool, details });

  // Actor check: the business assistant is only for shop owners.
  if (agent === "seller" && !user.shopName) return { ok: false, status: 403, error: "Open a shop to use the business assistant." };

  // Session check: a conversation id from the page must be this user's, with this agent.
  let sessionId = input.sessionId ?? null;
  if (sessionId && !(await ownsSession(sessionId, user.id, agent))) {
    await audit("session_refused", null, { sessionId });
    return { ok: false, status: 404, error: "That conversation was not found. Start a new one." };
  }

  // Limits: messages and real token spend, per user and for the whole site.
  const used = await tokensToday(user.id);
  const withinLimits =
    used.mine < config.agentDailyTokensPerUser &&
    used.everyone < config.agentDailyTokensTotal &&
    (await hit(`agent:user:${user.id}`, config.agentDailyLimitPerUser, 86_400)) &&
    (await hit("agent:all", config.agentDailyLimitTotal, 86_400));
  if (!withinLimits) {
    await audit("daily_limit_reached", sessionId, { tokensToday: used.mine });
    return { ok: false, status: 429, error: "You have reached today's limit for the assistant. Try again tomorrow." };
  }

  sessionId ??= await createSession(user.id, agent);
  if (Math.random() < 0.02) await pruneOldSessions();

  // Guardrails on the message itself.
  const { text: message, removed } = redactSensitive(input.message);
  if (removed.length) await audit("sensitive_data_removed", sessionId, { kinds: removed });
  if (looksLikeInjection(message)) await audit("suspected_prompt_injection", sessionId, { sample: message.slice(0, 200) });

  const history = await loadHistory(sessionId, HISTORY_MESSAGES);
  // Long-term memory: the user's saved preferences, across conversations.
  const remembered = memoryPrompt(await listMemory(user.id, agent));
  const started = Date.now();
  const session = sessionId;
  const propose = (action: string, payload: Record<string, unknown>, summary: string) =>
    createApproval({ userId: user.id, sessionId: session, action, payload, summary });

  try {
    const common = { history: [...history, { role: "user" as const, content: message }], complete: input.complete ?? openAiComplete, propose };
    const result =
      agent === "seller"
        ? await runAgent<SellerContext>({
            ...common,
            system: sellerSystemPrompt(user.shopName!) + remembered,
            tools: sellerTools as AgentTool<SellerContext>[],
            context: { sellerId: user.id, shopName: user.shopName! },
          })
        : await runAgent<ShopperContext>({
            ...common,
            system: shoppingSystemPrompt() + remembered,
            tools: shoppingTools,
            context: { userId: user.id },
          });

    // Tokens count toward the budget whether or not the answer completed.
    await recordRun({
      sessionId: session,
      userId: user.id,
      status: result.status,
      inputTokens: result.usage.inputTokens,
      outputTokens: result.usage.outputTokens,
      toolCalls: result.events.length,
      durationMs: Date.now() - started,
    });
    for (const event of result.events) {
      await audit(`tool_${event.decision}`, session, event.detail ? { detail: event.detail } : {}, event.tool);
    }
    if (result.status === "failed") {
      // The user never sees these proposals, so they cannot stay open.
      await expireApprovals(result.proposals.map((proposal) => proposal.id));
      await audit("run_failed", session);
      return { ok: false, status: 502, error: result.reply };
    }

    // Model text is stored and shown as plain text, with any secrets it echoed removed.
    const reply = redactSensitive(result.reply).text;
    const products = result.attachments.slice(0, PRODUCTS_SHOWN);
    await addMessages(session, [
      { role: "user", content: message },
      { role: "assistant", content: reply, meta: { products, approvalIds: result.proposals.map((proposal) => proposal.id) } },
    ]);
    return { ok: true, sessionId: session, reply, products, approvals: result.proposals };
  } catch (error) {
    console.error(`The ${agent} agent failed`, error);
    await audit("run_failed", session);
    return { ok: false, status: 502, error: "The assistant could not answer just now. Please try again." };
  }
};
