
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
        CREATE TABLE IF NOT EXISTS weather_snapshots (
          location TEXT PRIMARY KEY,
          forecast JSONB NOT NULL,
          stations JSONB NOT NULL,
          monthly_outlook JSONB NOT NULL,
          disease_risks JSONB NOT NULL,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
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
        CREATE TABLE IF NOT EXISTS what_if_scenarios (
          id TEXT NOT NULL,
          user_id TEXT NOT NULL,
          controls JSONB NOT NULL,
          result JSONB NOT NULL,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          PRIMARY KEY (user_id, id)
        )
      `;

      await sql`
        CREATE TABLE IF NOT EXISTS decision_audit (
          id TEXT NOT NULL,
          user_id TEXT NOT NULL,
          event_type TEXT NOT NULL,
          payload JSONB NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          PRIMARY KEY (user_id, id)
        )
      `;

      await sql`
        CREATE TABLE IF NOT EXISTS decision_outcomes (
          id TEXT NOT NULL,
          user_id TEXT NOT NULL,
          action_id TEXT NOT NULL,
          action_title TEXT NOT NULL,
          rating TEXT NOT NULL,
          note TEXT NOT NULL DEFAULT '',
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          PRIMARY KEY (user_id, id)
        )
      `;

      await sql`
        CREATE TABLE IF NOT EXISTS chat_messages (
          id TEXT NOT NULL,
          user_id TEXT NOT NULL,
          role TEXT NOT NULL,
          content TEXT NOT NULL,
          source TEXT NOT NULL DEFAULT 'user',
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          PRIMARY KEY (user_id, id)
        )
      `;

      await sql`
        CREATE TABLE IF NOT EXISTS disease_analyses (
          user_id TEXT NOT NULL,
          farm_id TEXT NOT NULL,
          locale TEXT NOT NULL DEFAULT 'en',
          fingerprint TEXT NOT NULL,
          data JSONB NOT NULL,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          PRIMARY KEY (user_id, farm_id, locale)
        )
      `;

      await sql`
        CREATE TABLE IF NOT EXISTS what_if_ai_analyses (
          user_id TEXT NOT NULL,
          farm_id TEXT NOT NULL,
          locale TEXT NOT NULL DEFAULT 'en',
          fingerprint TEXT NOT NULL,
          data JSONB NOT NULL,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          PRIMARY KEY (user_id, farm_id, locale, fingerprint)
        )
      `;

      await sql`
        CREATE INDEX IF NOT EXISTS soil_readings_user_field_date_idx
        ON soil_readings (user_id, field_id, reading_date DESC)
      `;

      await sql`
        CREATE INDEX IF NOT EXISTS decision_audit_user_created_idx
        ON decision_audit (user_id, created_at DESC)
      `;

      await sql`
        CREATE INDEX IF NOT EXISTS decision_outcomes_user_created_idx
        ON decision_outcomes (user_id, created_at DESC)
      `;

      await sql`
        CREATE INDEX IF NOT EXISTS chat_messages_user_created_idx
        ON chat_messages (user_id, created_at DESC)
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
