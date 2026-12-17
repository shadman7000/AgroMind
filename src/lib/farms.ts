import { farm } from "@/mocks";
import type { getDatabase } from "@/lib/database";

type Database = Awaited<ReturnType<typeof getDatabase>>;

export async function ensureUserFarm(sql: Database, userId: string) {
  const existing = await sql`
    SELECT 1 FROM farms WHERE user_id = ${userId} LIMIT 1
  `;
  if (existing.length > 0) return;

  await sql`
    INSERT INTO farms (id, user_id, data)
    VALUES (${farm.id}, ${userId}, ${JSON.stringify(farm)}::jsonb)
    ON CONFLICT (user_id, id) DO NOTHING
  `;
}
