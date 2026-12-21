-- What a reply showed besides its text (product links, approval cards), so a
-- conversation looks the same when it is opened again.
ALTER TABLE agent_messages ADD COLUMN meta jsonb;
