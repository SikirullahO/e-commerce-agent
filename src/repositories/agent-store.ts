import "server-only";
import { query } from "@/lib/db";

export type AgentName = "shopping" | "seller";

/** Conversations unused this long are deleted, with their messages. */
export const SESSION_RETENTION_DAYS = 30;
/** How long a proposed change waits for the user's answer. */
export const APPROVAL_MINUTES = 15;

export const createSession = async (userId: string, agent: AgentName) =>
  (await query<{ id: string }>("INSERT INTO agent_sessions (user_id, agent) VALUES ($1, $2) RETURNING id", [userId, agent]))[0].id;

/** The session check: true only for this user's own conversation with this agent. */
export const ownsSession = async (sessionId: string, userId: string, agent: AgentName) =>
  (await query("SELECT 1 FROM agent_sessions WHERE id = $1 AND user_id = $2 AND agent = $3", [sessionId, userId, agent])).length === 1;

/** The latest turns, oldest first. */
export const loadHistory = async (sessionId: string, limit: number) =>
  (
    await query<{ role: "user" | "assistant"; content: string }>(
      `SELECT role, content FROM (
         SELECT id, role, content FROM agent_messages WHERE session_id = $1 ORDER BY id DESC LIMIT $2
       ) latest ORDER BY id`,
      [sessionId, limit],
    )
  ).map((row) => ({ role: row.role, content: row.content }));

/** What a message showed besides its text. `note` marks the outcome of an approval. */
export interface MessageMeta {
  products?: unknown[];
  approvalIds?: string[];
  note?: boolean;
}

export const addMessages = async (sessionId: string, messages: { role: "user" | "assistant"; content: string; meta?: MessageMeta }[]) => {
  for (const message of messages) {
    await query("INSERT INTO agent_messages (session_id, role, content, meta) VALUES ($1, $2, $3, $4)", [
      sessionId,
      message.role,
      message.content,
      message.meta ? JSON.stringify(message.meta) : null,
    ]);
  }
  await query("UPDATE agent_sessions SET updated_at = now() WHERE id = $1", [sessionId]);
};

/** The user's most recent conversation with this agent, if one is still kept. */
export const latestSession = async (userId: string, agent: AgentName) =>
  (
    await query<{ id: string }>(
      `SELECT id FROM agent_sessions WHERE user_id = $1 AND agent = $2
          AND updated_at > now() - make_interval(days => $3)
        ORDER BY updated_at DESC LIMIT 1`,
      [userId, agent, SESSION_RETENTION_DAYS],
    )
  )[0]?.id ?? null;

/** A conversation as it was shown: the latest messages, oldest first, with their details. */
export const loadConversation = async (sessionId: string, limit: number) =>
  query<{ role: "user" | "assistant"; content: string; meta: MessageMeta | null }>(
    `SELECT role, content, meta FROM (
       SELECT id, role, content, meta FROM agent_messages WHERE session_id = $1 ORDER BY id DESC LIMIT $2
     ) latest ORDER BY id`,
    [sessionId, limit],
  );

export interface StoredApproval {
  id: string;
  summary: string;
  status: "pending" | "approved" | "rejected" | "expired" | "done" | "failed";
  result: string | null;
  expiresAt: Date;
}

/** The user's own approvals among these ids, as they stand now. */
export const approvalsByIds = async (userId: string, ids: string[]) =>
  ids.length
    ? (
        await query<{ id: string; summary: string; status: StoredApproval["status"]; result: string | null; expires_at: Date }>(
          "SELECT id, summary, status, result, expires_at FROM agent_approvals WHERE user_id = $1 AND id = ANY($2::uuid[])",
          [userId, ids],
        )
      ).map((row): StoredApproval => ({ id: row.id, summary: row.summary, status: row.status, result: row.result, expiresAt: row.expires_at }))
    : [];

/** Tokens spent since midnight UTC, by this user and by the whole site. */
export const tokensToday = async (userId: string) => {
  const [row] = await query<{ mine: number | null; everyone: number | null }>(
    `SELECT sum(input_tokens + output_tokens) FILTER (WHERE user_id = $1) AS mine,
            sum(input_tokens + output_tokens) AS everyone
       FROM agent_runs WHERE created_at >= date_trunc('day', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'`,
    [userId],
  );
  return { mine: row?.mine ?? 0, everyone: row?.everyone ?? 0 };
};

export const recordRun = async (run: {
  sessionId: string;
  userId: string;
  status: string;
  inputTokens: number;
  outputTokens: number;
  toolCalls: number;
  durationMs: number;
}) => {
  await query(
    `INSERT INTO agent_runs (session_id, user_id, status, input_tokens, output_tokens, tool_calls, duration_ms)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [run.sessionId, run.userId, run.status, run.inputTokens, run.outputTokens, run.toolCalls, run.durationMs],
  );
};

/** The audit trail. */
export const recordEvent = async (event: {
  userId: string;
  sessionId?: string | null;
  kind: string;
  tool?: string | null;
  details?: Record<string, unknown>;
}) => {
  await query("INSERT INTO agent_events (user_id, session_id, kind, tool, details) VALUES ($1, $2, $3, $4, $5)", [
    event.userId,
    event.sessionId ?? null,
    event.kind,
    event.tool ?? null,
    JSON.stringify(event.details ?? {}),
  ]);
};

export const createApproval = async (input: {
  userId: string;
  sessionId: string;
  action: string;
  payload: Record<string, unknown>;
  summary: string;
}) => {
  const [row] = await query<{ id: string; expires_at: Date }>(
    `INSERT INTO agent_approvals (user_id, session_id, action, payload, summary, expires_at)
     VALUES ($1, $2, $3, $4, $5, now() + make_interval(mins => $6)) RETURNING id, expires_at`,
    [input.userId, input.sessionId, input.action, JSON.stringify(input.payload), input.summary, APPROVAL_MINUTES],
  );
  return { id: row.id, summary: input.summary, expiresAt: row.expires_at.toISOString() };
};

/** Closes proposals the user never saw, e.g. when the answer that made them failed. */
export const expireApprovals = async (approvalIds: string[]) => {
  if (!approvalIds.length) return;
  await query("UPDATE agent_approvals SET status = 'expired' WHERE id = ANY($1::uuid[]) AND status = 'pending'", [approvalIds]);
};

export interface ClaimedApproval {
  id: string;
  sessionId: string;
  action: string;
  payload: Record<string, unknown>;
  summary: string;
  status: "approved" | "rejected" | "expired";
}

/**
 * Takes the user's answer to a proposal, once. Only its own user can answer,
 * only while it is pending, and an expired one is closed instead. Two clicks
 * at once: the second finds nothing to claim.
 */
export const claimApproval = async (approvalId: string, userId: string, decision: "approved" | "rejected") => {
  const [row] = await query<{ id: string; session_id: string; action: string; payload: Record<string, unknown>; summary: string; status: ClaimedApproval["status"] }>(
    `UPDATE agent_approvals
        SET status = CASE WHEN expires_at <= now() THEN 'expired' ELSE $3 END, decided_at = now()
      WHERE id = $1 AND user_id = $2 AND status = 'pending'
      RETURNING id, session_id, action, payload, summary, status`,
    [approvalId, userId, decision],
  );
  return row
    ? ({ id: row.id, sessionId: row.session_id, action: row.action, payload: row.payload, summary: row.summary, status: row.status } as ClaimedApproval)
    : null;
};

export const finishApproval = async (approvalId: string, status: "done" | "failed", result: string) => {
  await query("UPDATE agent_approvals SET status = $2, result = $3 WHERE id = $1", [approvalId, status, result]);
};

/** Old conversations go; run now and then rather than on every request. */
export const pruneOldSessions = async () => {
  await query("DELETE FROM agent_sessions WHERE updated_at < now() - make_interval(days => $1)", [SESSION_RETENTION_DAYS]);
  await query("UPDATE agent_approvals SET status = 'expired' WHERE status = 'pending' AND expires_at <= now()");
};
