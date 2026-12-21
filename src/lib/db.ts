import "server-only";
import pg from "pg";

// Postgres returns bigint and numeric (counts, money sums) as text. Ours are
// whole kobo, far below 2^53, so they are safe as JS numbers.
pg.types.setTypeParser(20, (value) => Number(value));
pg.types.setTypeParser(1700, (value) => Number(value));

const globalForPool = globalThis as unknown as { shopAgentPool?: pg.Pool };

const pool = () => {
  if (!globalForPool.shopAgentPool) {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) throw new Error("Set DATABASE_URL (see .env.example).");
    // Small: serverless platforms start many instances, each with its own pool.
    globalForPool.shopAgentPool = new pg.Pool({ connectionString, max: 5, idleTimeoutMillis: 10_000 });
  }
  return globalForPool.shopAgentPool;
};

export type Queryable = Pick<pg.PoolClient, "query">;

/** Every query is parameterised: values go in `params`, never into the SQL text. */
export const query = async <Row extends pg.QueryResultRow>(sql: string, params: unknown[] = [], db: Queryable = pool()) =>
  (await db.query<Row>(sql, params)).rows;

export const withTransaction = async <T>(work: (db: pg.PoolClient) => Promise<T>): Promise<T> => {
  const client = await pool().connect();
  try {
    await client.query("BEGIN");
    const result = await work(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
};

/** For tests and scripts that end the process. */
export const closePool = async () => {
  await globalForPool.shopAgentPool?.end();
  globalForPool.shopAgentPool = undefined;
};
