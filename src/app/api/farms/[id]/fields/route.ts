import { fields as seedFields } from "@/mocks";
import { logApiFailure, privateJson } from "@/lib/apiResponse";
import { requireUser } from "@/lib/authGuard";
import { getDatabase } from "@/lib/database";
import { ensureUserFarm } from "@/lib/farms";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(_request: Request, { params }: RouteContext) {
  const user = await requireUser();
  if (user instanceof Response) return user;
  const { id } = await params;

  if (!id.trim() || id.length > 100) {
    return privateJson({ error: "Invalid farm ID" }, 400);
  }

  try {
    const sql = await getDatabase();
    await ensureUserFarm(sql, user.userId);

    const farms = await sql`
      SELECT id FROM farms
      WHERE user_id = ${user.userId} AND id = ${id}
      LIMIT 1
    `;
    if (farms.length === 0) {
      return privateJson({ error: "Farm not found" }, 404);
    }

    const existingFields = await sql`
      SELECT id FROM fields WHERE user_id = ${user.userId} LIMIT 1
    `;
    if (existingFields.length === 0) {
      await Promise.all(
        seedFields.map((field) =>
          sql`
            INSERT INTO fields (id, user_id, data)
            VALUES (${field.id}, ${user.userId}, ${JSON.stringify(field)}::jsonb)
            ON CONFLICT (user_id, id) DO NOTHING
          `,
        ),
      );
    }

    const rows = await sql`
      SELECT data FROM fields WHERE user_id = ${user.userId} ORDER BY id
    `;
    return privateJson(rows.map((row) => row.data));
  } catch (error) {
    logApiFailure("GET /api/farms/[id]/fields", error);
    return privateJson({ error: "Unable to load farm fields" }, 503);
  }
}
