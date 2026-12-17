
import { neon } from "@neondatabase/serverless";

let tablesReady: Promise<void> | undefined;

export async function getDatabase() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL is not configured");
  }

  const sql = neon(connectionString);
  if (!tablesReady) {
    tablesReady = (async () => {
      await sql`
        CREATE TABLE IF NOT EXISTS fields (
          id TEXT NOT NULL,
          user_id TEXT NOT NULL,
          data JSONB NOT NULL,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          PRIMARY KEY (user_id, id)
        )
      `;

      await sql`
        CREATE TABLE IF NOT EXISTS plans (
          id TEXT NOT NULL,
          user_id TEXT NOT NULL,
          actions JSONB NOT NULL,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          PRIMARY KEY (user_id, id)
        )
      `;

      await sql`
        CREATE TABLE IF NOT EXISTS jobs (
          id TEXT NOT NULL,
          user_id TEXT NOT NULL,
          job_date DATE NOT NULL,
          data JSONB NOT NULL,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          PRIMARY KEY (user_id, job_date, id)
        )
      `;
    })();
  }

  try {
    await tablesReady;
  } catch (error) {
    tablesReady = undefined;
    throw error;
  }

  return sql;
}
