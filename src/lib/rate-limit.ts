import "server-only";
import { query } from "./db";

/**
 * Counts one use of `key` in the current fixed window and says whether it is
 * still within `limit`. Kept in Postgres so every server instance shares it.
 */
export const hit = async (key: string, limit: number, windowSeconds: number) => {
  const [row] = await query<{ count: number }>(
    `INSERT INTO rate_limits (key, window_start, count)
     VALUES ($1, to_timestamp(floor(extract(epoch FROM now()) / $2) * $2), 1)
     ON CONFLICT (key, window_start) DO UPDATE SET count = rate_limits.count + 1
     RETURNING count`,
    [key, windowSeconds],
  );
  // Old windows are cleared now and then, not on every request.
  if (Math.random() < 0.01) {
    await query("DELETE FROM rate_limits WHERE window_start < now() - interval '2 days'");
  }
  return row.count <= limit;
};
