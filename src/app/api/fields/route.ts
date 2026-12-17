import { fields as seedFields } from "@/mocks";
import { logApiFailure, privateJson } from "@/lib/apiResponse";
import { requireUser } from "@/lib/authGuard";
import { getDatabase } from "@/lib/database";
import { parseFieldPlot } from "@/lib/farmValidation";
import {
  ensureUserSoilReadings,
  upsertFieldSoilSnapshot,
} from "@/lib/soil";

export async function GET() {
  const user = await requireUser();
  if (user instanceof Response) return user;

  try {
    const sql = await getDatabase();
    const existing = await sql`
      SELECT id FROM fields WHERE user_id = ${user.userId} LIMIT 1
    `;

    if (existing.length === 0) {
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
    const counts = await sql`
      SELECT COUNT(*)::int AS count FROM fields WHERE user_id = ${user.userId}
    `;
    if (Number(counts[0]?.count ?? 0) >= 7) {
      return privateJson({ error: "Field limit reached" }, 409);
    }

    const inserted = await sql`
      INSERT INTO fields (id, user_id, data)
      VALUES (${field.id}, ${user.userId}, ${JSON.stringify(field)}::jsonb)
      ON CONFLICT (user_id, id) DO NOTHING
      RETURNING id
    `;
    if (inserted.length === 0) {
      return privateJson({ error: "Field already exists" }, 409);
    }
    await upsertFieldSoilSnapshot(sql, user.userId, field);
    return privateJson(field, 201);
  } catch (error) {
    logApiFailure("POST /api/fields", error);
    return privateJson({ error: "Unable to create field" }, 503);
  }
}

export async function PUT(request: Request) {
  const user = await requireUser();
  if (user instanceof Response) return user;

  let isReset = false;
  let fields;
  try {
    const body: unknown = await request.json();
    if (
      typeof body === "object" &&
      body !== null &&
      "reset" in body &&
      body.reset === true
    ) {
      isReset = true;
      fields = seedFields;
    } else if (
      typeof body === "object" &&
      body !== null &&
      "fields" in body &&
      Array.isArray(body.fields)
    ) {
      const parsed = body.fields.map(parseFieldPlot);
      fields = parsed.every((field) => field !== null) ? parsed : null;
    } else {
      fields = null;
    }
  } catch {
    return privateJson({ error: "Invalid field data" }, 400);
  }
  if (
    !fields ||
    fields.length === 0 ||
    fields.length > 7 ||
    new Set(fields.map((field) => field.id)).size !== fields.length
  ) {
    return privateJson({ error: "Invalid field data" }, 400);
  }

  try {
    const sql = await getDatabase();
    await sql.transaction((transaction) => [
      transaction`DELETE FROM fields WHERE user_id = ${user.userId}`,
      ...fields.map(
        (field) =>
          transaction`
            INSERT INTO fields (id, user_id, data)
            VALUES (${field.id}, ${user.userId}, ${JSON.stringify(field)}::jsonb)
          `,
      ),
    ]);
    if (isReset) {
      await sql`DELETE FROM soil_readings WHERE user_id = ${user.userId}`;
      await ensureUserSoilReadings(sql, user.userId);
    } else {
      await Promise.all(
        fields.map((field) => upsertFieldSoilSnapshot(sql, user.userId, field)),
      );
    }
    return privateJson(fields);
  } catch (error) {
    logApiFailure("PUT /api/fields", error);
    return privateJson({ error: "Unable to replace fields" }, 503);
  }
}
