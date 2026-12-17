import { fields as seedFields } from "@/mocks";
import { logApiFailure, privateJson } from "@/lib/apiResponse";
import { requireUser } from "@/lib/authGuard";
import { getDatabase } from "@/lib/database";
import { getLocationFields, getUserFarm } from "@/lib/farms";
import { parseFieldPlot } from "@/lib/farmValidation";
import {
  createStarterFieldForLocation,
  DEFAULT_LOCATION,
  DEFAULT_LOCATION_CACHE_KEY,
  getFieldLocationKey,
  resolveFarmCoordinates,
} from "@/lib/locations";
import {
  ensureUserSoilReadings,
  upsertFieldSoilSnapshot,
} from "@/lib/soil";
import type { FieldPlot } from "@/mocks/types";

export async function GET() {
  const user = await requireUser();
  if (user instanceof Response) return user;

  try {
    const sql = await getDatabase();
    const activeFarm = await getUserFarm(sql, user.userId);
    const coords = resolveFarmCoordinates(activeFarm);
    const locationFields = await getLocationFields(sql, user.userId, coords);
    return privateJson(locationFields);
  } catch (error) {
    logApiFailure("GET /api/fields", error);
    return privateJson({ error: "Unable to load fields" }, 503);
  }
}

export async function POST(request: Request) {
  const user = await requireUser();
  if (user instanceof Response) return user;

  let field;
  try {
    field = parseFieldPlot(await request.json());
  } catch {
    return privateJson({ error: "Invalid field data" }, 400);
  }
  if (!field) {
    return privateJson({ error: "Invalid field data" }, 400);
  }

  try {
    const sql = await getDatabase();
    const activeFarm = await getUserFarm(sql, user.userId);
    const coords = resolveFarmCoordinates(activeFarm);

    const existingRows = await sql`
      SELECT data FROM fields WHERE user_id = ${user.userId}
    `;
    const locationKey = field.locationKey ?? coords.cacheKey;
    const locationCount = existingRows
      .map((row) => row.data as FieldPlot)
      .filter((f) => getFieldLocationKey(f) === locationKey).length;

    if (locationCount >= 7) {
      return privateJson({ error: "Field limit reached" }, 409);
    }

    const scopedField: FieldPlot = {
      ...field,
      locationKey,
      locationName: field.locationName ?? coords.name,
    };

    const inserted = await sql`
      INSERT INTO fields (id, user_id, data)
      VALUES (${scopedField.id}, ${user.userId}, ${JSON.stringify(scopedField)}::jsonb)
      ON CONFLICT (user_id, id) DO NOTHING
      RETURNING id
    `;
    if (inserted.length === 0) {
      return privateJson({ error: "Field already exists" }, 409);
    }
    await upsertFieldSoilSnapshot(sql, user.userId, scopedField);
    return privateJson(scopedField, 201);
  } catch (error) {
    logApiFailure("POST /api/fields", error);
    return privateJson({ error: "Unable to create field" }, 503);
  }
}

export async function PUT(request: Request) {
  const user = await requireUser();
  if (user instanceof Response) return user;

  let isReset = false;
  let requestedFields: FieldPlot[] | null = null;
  try {
    const body: unknown = await request.json();
    if (
      typeof body === "object" &&
      body !== null &&
      "reset" in body &&
      body.reset === true
    ) {
      isReset = true;
    } else if (
      typeof body === "object" &&
      body !== null &&
      "fields" in body &&
      Array.isArray(body.fields)
    ) {
      const parsed = body.fields.map(parseFieldPlot);
      requestedFields = parsed.every((field) => field !== null)
        ? (parsed as FieldPlot[])
        : null;
    }
  } catch {
    return privateJson({ error: "Invalid field data" }, 400);
  }

  if (
    !isReset &&
    (!requestedFields ||
      requestedFields.length === 0 ||
      requestedFields.length > 7 ||
      new Set(requestedFields.map((field) => field.id)).size !==
        requestedFields.length)
  ) {
    return privateJson({ error: "Invalid field data" }, 400);
  }

  try {
    const sql = await getDatabase();
    const activeFarm = await getUserFarm(sql, user.userId);
    const coords = resolveFarmCoordinates(activeFarm);

    const fieldsToSave: FieldPlot[] = isReset
      ? coords.cacheKey === DEFAULT_LOCATION_CACHE_KEY
        ? seedFields.map((f) => ({
            ...f,
            locationKey: DEFAULT_LOCATION_CACHE_KEY,
            locationName: DEFAULT_LOCATION.name,
          }))
        : [createStarterFieldForLocation(coords)]
      : (requestedFields ?? []).map((f) => ({
          ...f,
          locationKey: f.locationKey ?? coords.cacheKey,
          locationName: f.locationName ?? coords.name,
        }));

    const existingRows = await sql`
      SELECT id, data FROM fields WHERE user_id = ${user.userId}
    `;
    const targetIds = existingRows
      .filter(
        (row) => getFieldLocationKey(row.data as FieldPlot) === coords.cacheKey,
      )
      .map((row) => String(row.id));

    await sql.transaction((transaction) => [
      ...targetIds.map(
        (targetId) =>
          transaction`DELETE FROM fields WHERE user_id = ${user.userId} AND id = ${targetId}`,
      ),
      ...fieldsToSave.map(
        (field) =>
          transaction`
            INSERT INTO fields (id, user_id, data)
            VALUES (${field.id}, ${user.userId}, ${JSON.stringify(field)}::jsonb)
            ON CONFLICT (user_id, id)
            DO UPDATE SET data = EXCLUDED.data, updated_at = NOW()
          `,
      ),
    ]);

    for (const oldId of targetIds) {
      await sql`
        DELETE FROM soil_readings
        WHERE user_id = ${user.userId} AND field_id = ${oldId}
      `;
    }

    if (isReset && coords.cacheKey === DEFAULT_LOCATION_CACHE_KEY) {
      await ensureUserSoilReadings(sql, user.userId);
    } else {
      await Promise.all(
        fieldsToSave.map((field) =>
          upsertFieldSoilSnapshot(sql, user.userId, field),
        ),
      );
    }

    return privateJson(fieldsToSave);
  } catch (error) {
    logApiFailure("PUT /api/fields", error);
    return privateJson({ error: "Unable to replace fields" }, 503);
  }
}
