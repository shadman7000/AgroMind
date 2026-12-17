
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

      await sql`
        CREATE TABLE IF NOT EXISTS soil_readings (
          id TEXT NOT NULL,
          user_id TEXT NOT NULL,
          field_id TEXT NOT NULL,
          reading_date DATE NOT NULL,
          data JSONB NOT NULL,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          PRIMARY KEY (user_id, id)
        )
      `;

      await sql`
        CREATE TABLE IF NOT EXISTS farms (
          id TEXT NOT NULL,
          user_id TEXT NOT NULL,
          data JSONB NOT NULL,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          PRIMARY KEY (user_id, id)
        )
      `;

      await sql`
        CREATE TABLE IF NOT EXISTS market_prices (
          crop TEXT PRIMARY KEY,
          data JSONB NOT NULL,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;

      await sql`
        CREATE INDEX IF NOT EXISTS soil_readings_user_field_date_idx
        ON soil_readings (user_id, field_id, reading_date DESC)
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
