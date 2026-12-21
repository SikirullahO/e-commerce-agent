-- What each assistant remembers for a user across conversations: lasting
-- preferences the user stated, which they can see and delete.
CREATE TABLE agent_memory (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  agent      text NOT NULL CHECK (agent IN ('shopping', 'seller')),
  topic      text NOT NULL,
  note       text NOT NULL CHECK (char_length(note) BETWEEN 2 AND 200),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX agent_memory_note_idx ON agent_memory (user_id, agent, lower(note));
