import { logApiFailure, privateJson } from "@/lib/apiResponse";
import { requireUser } from "@/lib/authGuard";
import { getDatabase } from "@/lib/database";
import { parseFieldPlot } from "@/lib/farmValidation";
import { DEFAULT_LOCATION, getFieldLocationKey } from "@/lib/locations";
import {
  ensureUserSoilReadings,
  fieldPlotToSoilReading,
  normalizeSoilReading,
} from "@/lib/soil";
import type { FieldPlot } from "@/mocks/types";

export async function GET() {
  const user = await requireUser();
  if (user instanceof Response) return user;

  try {
    const sql = await getDatabase();
    await ensureUserSoilReadings(sql, user.userId);

    const [soilRows, fieldRows] = await Promise.all([
      sql`
        SELECT id, field_id, reading_date, data
        FROM soil_readings
        WHERE user_id = ${user.userId}
        ORDER BY reading_date DESC, updated_at DESC, id ASC
      `,
      sql`
        SELECT id, data
        FROM fields
        WHERE user_id = ${user.userId}
        ORDER BY id
      `,
    ]);

    const liveFields = new Map<string, FieldPlot>();
    for (const row of fieldRows) {
      const parsed = parseFieldPlot(row.data);
      if (parsed) {
        liveFields.set(parsed.id, parsed);
      }
    }

    const seenFieldIds = new Set<string>();
    const readings = [];

    for (const row of soilRows) {
      const fieldId = typeof row.field_id === "string" ? row.field_id : "";
      if (liveFields.size > 0 && !liveFields.has(fieldId)) {
        continue;
      }
      seenFieldIds.add(fieldId);
      const liveField = liveFields.get(fieldId);
      readings.push(
        normalizeSoilReading(
          row,
          liveField?.name,
          liveField
            ? {
                locationKey: getFieldLocationKey(liveField),
                locationName: liveField.locationName ?? DEFAULT_LOCATION.name,
              }
            : undefined,
        ),
      );
    }

    const missingReadings = [];
    for (const field of liveFields.values()) {
      if (!seenFieldIds.has(field.id)) {
        missingReadings.push(
          fieldPlotToSoilReading({
            ...field,
            locationKey: getFieldLocationKey(field),
            locationName: field.locationName ?? DEFAULT_LOCATION.name,
          }),
        );
      }
    }

    return privateJson([...missingReadings, ...readings]);
  } catch (error) {
    logApiFailure("GET /api/soil", error);
    return privateJson({ error: "Unable to load soil readings" }, 503);
  }
}
