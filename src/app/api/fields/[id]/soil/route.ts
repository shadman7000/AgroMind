import { fields as seedFields } from "@/mocks";
import { logApiFailure, privateJson } from "@/lib/apiResponse";
import { requireUser } from "@/lib/authGuard";
import { getDatabase } from "@/lib/database";
import {
  ensureUserSoilReadings,
  normalizeSoilReading,
} from "@/lib/soil";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(_request: Request, { params }: RouteContext) {
  const user = await requireUser();
  if (user instanceof Response) return user;
  const { id } = await params;

  if (!id.trim() || id.length > 100) {
    return privateJson({ error: "Invalid field ID" }, 400);
  }

  try {
    const sql = await getDatabase();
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

    const fields = await sql`
      SELECT data FROM fields
      WHERE user_id = ${user.userId} AND id = ${id}
      LIMIT 1
    `;
    if (fields.length === 0) {
      return privateJson({ error: "Field not found" }, 404);
    }

    const fieldData: unknown = fields[0].data;
    const fieldName =
      typeof fieldData === "object" &&
      fieldData !== null &&
      "name" in fieldData &&
      typeof fieldData.name === "string"
        ? fieldData.name
        : id;

    await ensureUserSoilReadings(sql, user.userId);
    const rows = await sql`
      SELECT id, field_id, reading_date, data
      FROM soil_readings
      WHERE user_id = ${user.userId} AND field_id = ${id}
      ORDER BY reading_date DESC, updated_at DESC, id DESC
    `;
    const history = rows.map((row) => normalizeSoilReading(row, fieldName));

    return privateJson({
      fieldId: id,
      fieldName,
      latest: history[0] ?? null,
      history,
    });
  } catch (error) {
    logApiFailure("GET /api/fields/[id]/soil", error);
    return privateJson({ error: "Unable to load field soil readings" }, 503);
  }
}
