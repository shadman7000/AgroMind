import { soilHistory } from "@/mocks";
import type { FieldPlot, SoilReading } from "@/mocks/types";
import type { getDatabase } from "@/lib/database";

type Database = Awaited<ReturnType<typeof getDatabase>>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function numberValue(value: unknown) {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

export function buildSoilNote(
  reading: Pick<
    SoilReading,
    "moisturePct" | "ph" | "nitrogen" | "phosphorus" | "potassium"
  > & { note?: unknown },
) {
  if (typeof reading.note === "string" && reading.note.trim().length > 0) {
    return reading.note;
  }

  const observations = [
    reading.moisturePct < 35
      ? "Soil moisture is low"
      : reading.moisturePct > 75
        ? "Soil moisture is high"
        : "Soil moisture is steady",
    reading.ph < 5.5
      ? "soil is acidic"
      : reading.ph > 7.5
        ? "soil is alkaline"
        : "soil pH is in a suitable range",
  ];
  const lowNutrients = [
    reading.nitrogen < 20 ? "nitrogen" : null,
    reading.phosphorus < 15 ? "phosphorus" : null,
    reading.potassium < 20 ? "potassium" : null,
  ].filter((nutrient): nutrient is string => nutrient !== null);

  if (lowNutrients.length > 0) {
    observations.push(`${lowNutrients.join(", ")} may need attention`);
  } else {
    observations.push("NPK levels look steady");
  }

  return `${observations.join("; ")}.`;
}

export function normalizeSoilReading(
  row: unknown,
  fieldName?: string,
  locationInfo?: { locationKey?: string; locationName?: string },
): SoilReading {
  const rowData = isRecord(row) ? row : {};
  const data = isRecord(rowData.data) ? rowData.data : {};
  const reading = {
    moisturePct: numberValue(data.moisturePct),
    ph: numberValue(data.ph),
    nitrogen: numberValue(data.nitrogen),
    phosphorus: numberValue(data.phosphorus),
    potassium: numberValue(data.potassium),
    note: data.note,
  };
  const rawDate = rowData.reading_date;
  const date =
    rawDate instanceof Date
      ? rawDate.toISOString().slice(0, 10)
      : typeof rawDate === "string"
        ? rawDate.slice(0, 10)
        : "";

  const normalized: SoilReading = {
    id: typeof rowData.id === "string" ? rowData.id : "",
    fieldId: typeof rowData.field_id === "string" ? rowData.field_id : "",
    fieldName:
      fieldName ??
      (typeof data.fieldName === "string"
        ? data.fieldName
        : typeof rowData.field_id === "string"
          ? rowData.field_id
          : ""),
    date,
    nitrogen: reading.nitrogen,
    phosphorus: reading.phosphorus,
    potassium: reading.potassium,
    moisturePct: reading.moisturePct,
    ph: reading.ph,
    note: buildSoilNote(reading),
  };
  const locKey =
    locationInfo?.locationKey ??
    (typeof data.locationKey === "string" ? data.locationKey : undefined);
  const locName =
    locationInfo?.locationName ??
    (typeof data.locationName === "string" ? data.locationName : undefined);
  if (locKey) normalized.locationKey = locKey;
  if (locName) normalized.locationName = locName;
  return normalized;
}

export function getTodayDhakaDate() {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Dhaka",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const year = parts.find((part) => part.type === "year")?.value;
  const month = parts.find((part) => part.type === "month")?.value;
  const day = parts.find((part) => part.type === "day")?.value;
  return `${year}-${month}-${day}`;
}

export function fieldPlotToSoilReading(field: FieldPlot): SoilReading {
  const reading: SoilReading = {
    id: `live-${field.id}`,
    fieldId: field.id,
    fieldName: field.name,
    date: getTodayDhakaDate(),
    nitrogen: field.nitrogen,
    phosphorus: field.phosphorus,
    potassium: field.potassium,
    moisturePct: field.moisturePct,
    ph: field.ph,
    note: buildSoilNote({
      moisturePct: field.moisturePct,
      ph: field.ph,
      nitrogen: field.nitrogen,
      phosphorus: field.phosphorus,
      potassium: field.potassium,
      note: field.statusNote,
    }),
  };
  if (field.locationKey) reading.locationKey = field.locationKey;
  if (field.locationName) reading.locationName = field.locationName;
  return reading;
}

export async function upsertFieldSoilSnapshot(
  sql: Database,
  userId: string,
  field: FieldPlot,
) {
  const reading = fieldPlotToSoilReading(field);
  await sql`
    INSERT INTO soil_readings (
      id, user_id, field_id, reading_date, data, updated_at
    )
    VALUES (
      ${reading.id},
      ${userId},
      ${reading.fieldId},
      ${reading.date},
      ${JSON.stringify(reading)}::jsonb,
      NOW()
    )
    ON CONFLICT (user_id, id)
    DO UPDATE SET
      field_id = EXCLUDED.field_id,
      reading_date = EXCLUDED.reading_date,
      data = EXCLUDED.data,
      updated_at = NOW()
  `;
}

export async function ensureUserSoilReadings(sql: Database, userId: string) {
  const existing = await sql`
    SELECT 1 FROM soil_readings WHERE user_id = ${userId} LIMIT 1
  `;
  if (existing.length > 0) return;

  await Promise.all(
    soilHistory.map((reading) =>
      sql`
        INSERT INTO soil_readings (
          id, user_id, field_id, reading_date, data
        )
        VALUES (
          ${reading.id},
          ${userId},
          ${reading.fieldId},
          ${reading.date},
          ${JSON.stringify(reading)}::jsonb
        )
        ON CONFLICT (user_id, id) DO NOTHING
      `,
    ),
  );
}
