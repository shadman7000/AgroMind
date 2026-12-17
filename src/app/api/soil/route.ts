import { logApiFailure, privateJson } from "@/lib/apiResponse";
import { requireUser } from "@/lib/authGuard";
import { getDatabase } from "@/lib/database";
import { ensureUserSoilReadings, normalizeSoilReading } from "@/lib/soil";

export async function GET() {
  const user = await requireUser();
  if (user instanceof Response) return user;

  try {
    const sql = await getDatabase();
    await ensureUserSoilReadings(sql, user.userId);

    const rows = await sql`
      SELECT id, field_id, reading_date, data
      FROM soil_readings
      WHERE user_id = ${user.userId}
      ORDER BY reading_date DESC, id ASC
    `;
    return privateJson(rows.map((row) => normalizeSoilReading(row)));
  } catch (error) {
    logApiFailure("GET /api/soil", error);
    return privateJson({ error: "Unable to load soil readings" }, 503);
  }
}
