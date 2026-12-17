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

    const rows = await sql`
      SELECT data FROM farms
      WHERE user_id = ${user.userId} AND id = ${id}
      LIMIT 1
    `;
    if (rows.length === 0) {
      return privateJson({ error: "Farm not found" }, 404);
    }

    return privateJson(rows[0].data);
  } catch (error) {
    logApiFailure("GET /api/farms/[id]", error);
    return privateJson({ error: "Unable to load farm" }, 503);
  }
}
