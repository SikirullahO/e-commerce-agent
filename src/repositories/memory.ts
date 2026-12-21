import "server-only";
import { query, withTransaction } from "@/lib/db";
import type { AgentName } from "./agent-store";

/** Notes kept per user and assistant; the oldest must be removed before more fit. */
export const MAX_MEMORY_NOTES = 20;

export interface MemoryNote {
  id: string;
  agent: AgentName;
  topic: string;
  note: string;
  createdAt: Date;
}

const toNote = (row: { id: string; agent: AgentName; topic: string; note: string; created_at: Date }): MemoryNote => ({
  id: row.id,
  agent: row.agent,
  topic: row.topic,
  note: row.note,
  createdAt: row.created_at,
});

export const listMemory = async (userId: string, agent?: AgentName) =>
  (
    await query<{ id: string; agent: AgentName; topic: string; note: string; created_at: Date }>(
      `SELECT id, agent, topic, note, created_at FROM agent_memory
        WHERE user_id = $1 AND ($2::text IS NULL OR agent = $2) ORDER BY created_at, id`,
      [userId, agent ?? null],
    )
  ).map(toNote);

export type SaveResult = { status: "saved" | "exists"; id: string } | { status: "full" };

export const saveMemory = async (userId: string, agent: AgentName, topic: string, note: string): Promise<SaveResult> =>
  withTransaction<SaveResult>(async (db) => {
    // One save at a time per user, so the cap holds.
    await db.query("SELECT 1 FROM users WHERE id = $1 FOR UPDATE", [userId]);
    const [existing] = (
      await db.query<{ id: string }>("SELECT id FROM agent_memory WHERE user_id = $1 AND agent = $2 AND lower(note) = lower($3)", [
        userId,
        agent,
        note,
      ])
    ).rows;
    if (existing) return { status: "exists", id: existing.id };
    const [{ count }] = (
      await db.query<{ count: number }>("SELECT count(*)::int AS count FROM agent_memory WHERE user_id = $1 AND agent = $2", [userId, agent])
    ).rows;
    if (count >= MAX_MEMORY_NOTES) return { status: "full" };
    const [row] = (
      await db.query<{ id: string }>("INSERT INTO agent_memory (user_id, agent, topic, note) VALUES ($1, $2, $3, $4) RETURNING id", [
        userId,
        agent,
        topic,
        note,
      ])
    ).rows;
    return { status: "saved", id: row.id };
  });

/** Only the user's own note can go. */
export const forgetMemory = async (userId: string, noteId: string) =>
  (await query("DELETE FROM agent_memory WHERE id = $1 AND user_id = $2 RETURNING id", [noteId, userId])).length > 0;
