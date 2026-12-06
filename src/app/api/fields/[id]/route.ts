import { logApiFailure, privateJson } from "@/lib/apiResponse";
import { requireUser } from "@/lib/authGuard";
import { getDatabase } from "@/lib/database";
import { parseFieldPlot } from "@/lib/farmValidation";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(_request: Request, { params }: RouteContext) {
  const user = await requireUser();
  if (user instanceof Response) return user;
  const { id } = await params;

  try {
    const sql = await getDatabase();
    const rows = await sql`
      SELECT data FROM fields WHERE user_id = ${user.userId} AND id = ${id} LIMIT 1
    `;
    if (rows.length === 0) {
      return privateJson({ error: "Field not found" }, 404);
    }
    return privateJson(rows[0].data);
  } catch (error) {
    logApiFailure("GET /api/fields/[id]", error);
    return privateJson({ error: "Unable to load field" }, 503);
  }
}

export async function PUT(request: Request, { params }: RouteContext) {
  const user = await requireUser();
  if (user instanceof Response) return user;
  const { id } = await params;

  let field;
  try {
    field = parseFieldPlot(await request.json());
  } catch {
    return privateJson({ error: "Invalid field data" }, 400);
  }
  if (!field || field.id !== id) {
    return privateJson({ error: "Invalid field data" }, 400);
  }

  try {
    const sql = await getDatabase();
    const rows = await sql`
      UPDATE fields
      SET data = ${JSON.stringify(field)}::jsonb, updated_at = NOW()
      WHERE user_id = ${user.userId} AND id = ${id}
      RETURNING id
    `;
    if (rows.length === 0) {
      return privateJson({ error: "Field not found" }, 404);
    }
    return privateJson(field);
  } catch (error) {
    logApiFailure("PUT /api/fields/[id]", error);
    return privateJson({ error: "Unable to update field" }, 503);
  }
}

export async function DELETE(_request: Request, { params }: RouteContext) {
  const user = await requireUser();
  if (user instanceof Response) return user;
  const { id } = await params;

  try {
    const sql = await getDatabase();
    const rows = await sql`
      DELETE FROM fields AS target
      WHERE target.user_id = ${user.userId}
        AND target.id = ${id}
        AND (
          SELECT COUNT(*) FROM fields WHERE user_id = ${user.userId}
        ) > 1
      RETURNING target.id
    `;
    if (rows.length > 0) {
      return privateJson({ success: true });
    }

    const existing = await sql`
      SELECT id FROM fields WHERE user_id = ${user.userId} AND id = ${id} LIMIT 1
    `;
    return existing.length === 0
      ? privateJson({ error: "Field not found" }, 404)
      : privateJson({ error: "At least one field must remain" }, 409);
  } catch (error) {
    logApiFailure("DELETE /api/fields/[id]", error);
    return privateJson({ error: "Unable to delete field" }, 503);
  }
}
