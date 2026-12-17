import { logApiFailure, privateJson } from "@/lib/apiResponse";
import { requireUser } from "@/lib/authGuard";
import { getDatabase } from "@/lib/database";
import {
  getFieldPlotValidationError,
  parseFieldPlot,
} from "@/lib/farmValidation";
import { getFieldLocationKey } from "@/lib/locations";
import { upsertFieldSoilSnapshot } from "@/lib/soil";
import type { FieldPlot } from "@/mocks/types";

type RouteContext = { params: Promise<{ id: string }> };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export async function GET(_request: Request, { params }: RouteContext) {
  const user = await requireUser();
  if (user instanceof Response) return user;
  const { id } = await params;

  if (!id.trim() || id.length > 100) {
    return privateJson({ error: "Invalid field ID" }, 400);
  }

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

  if (!id.trim() || id.length > 100) {
    return privateJson({ error: "Invalid field ID" }, 400);
  }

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
    await upsertFieldSoilSnapshot(sql, user.userId, field);
    return privateJson(field);
  } catch (error) {
    logApiFailure("PUT /api/fields/[id]", error);
    return privateJson({ error: "Unable to update field" }, 503);
  }
}

export async function PATCH(request: Request, { params }: RouteContext) {
  const user = await requireUser();
  if (user instanceof Response) return user;
  const { id } = await params;

  if (!id.trim() || id.length > 100) {
    return privateJson({ error: "Invalid field ID" }, 400);
  }

  let patch: Record<string, unknown>;
  try {
    const body: unknown = await request.json();
    if (!isRecord(body)) {
      return privateJson({ error: "Field updates must be a JSON object" }, 400);
    }

    patch = body;
  } catch {
    return privateJson({ error: "Invalid JSON body" }, 400);
  }

  if (Object.prototype.hasOwnProperty.call(patch, "id")) {
    return privateJson({ error: "Field ID cannot be changed" }, 400);
  }

  const allowedFields = new Set([
    "name",
    "crop",
    "areaAcres",
    "statusNote",
    "moisturePct",
    "moistureHistory",
    "nitrogen",
    "phosphorus",
    "potassium",
    "ph",
    "row",
    "col",
    "locationKey",
    "locationName",
    "mapX",
    "mapY",
    "mapWidth",
    "mapHeight",
  ]);
  const invalidKey = Object.keys(patch).find((key) => !allowedFields.has(key));
  if (invalidKey) {
    return privateJson({ error: `Unsupported field: ${invalidKey}` }, 400);
  }
  if (Object.keys(patch).length === 0) {
    return privateJson({ error: "At least one field value is required" }, 400);
  }

  try {
    const sql = await getDatabase();
    const rows = await sql`
      SELECT data FROM fields WHERE user_id = ${user.userId} AND id = ${id} LIMIT 1
    `;
    if (rows.length === 0) {
      return privateJson({ error: "Field not found" }, 404);
    }

    const existing = parseFieldPlot(rows[0].data);
    if (!existing) {
      logApiFailure("PATCH /api/fields/[id]", new Error("Stored field data is invalid"));
      return privateJson({ error: "Unable to update invalid stored field data" }, 503);
    }

    const merged = { ...existing, ...patch };
    const validationError = getFieldPlotValidationError(merged);
    if (validationError) {
      return privateJson({ error: validationError }, 400);
    }

    const field = parseFieldPlot(merged);
    if (!field) {
      return privateJson({ error: "Field data is invalid" }, 400);
    }

    const updated = await sql`
      UPDATE fields
      SET data = ${JSON.stringify(field)}::jsonb, updated_at = NOW()
      WHERE user_id = ${user.userId} AND id = ${id}
      RETURNING id
    `;
    if (updated.length === 0) {
      return privateJson({ error: "Field not found" }, 404);
    }
    await upsertFieldSoilSnapshot(sql, user.userId, field);
    return privateJson(field);
  } catch (error) {
    logApiFailure("PATCH /api/fields/[id]", error);
    return privateJson({ error: "Unable to update field" }, 503);
  }
}

export async function DELETE(_request: Request, { params }: RouteContext) {
  const user = await requireUser();
  if (user instanceof Response) return user;
  const { id } = await params;

  if (!id.trim() || id.length > 100) {
    return privateJson({ error: "Invalid field ID" }, 400);
  }

  try {
    const sql = await getDatabase();
    const allRows = await sql`
      SELECT id, data FROM fields WHERE user_id = ${user.userId}
    `;
    const targetRow = allRows.find((row) => String(row.id) === id);
    if (!targetRow) {
      return privateJson({ error: "Field not found" }, 404);
    }

    const targetLocKey = getFieldLocationKey(targetRow.data as FieldPlot);
    const sameLocationCount = allRows.filter(
      (row) => getFieldLocationKey(row.data as FieldPlot) === targetLocKey,
    ).length;

    if (sameLocationCount <= 1) {
      return privateJson({ error: "At least one field must remain" }, 409);
    }

    await sql`
      DELETE FROM fields WHERE user_id = ${user.userId} AND id = ${id}
    `;
    await sql`
      DELETE FROM soil_readings
      WHERE user_id = ${user.userId} AND field_id = ${id}
    `;
    return privateJson({ success: true });
  } catch (error) {
    logApiFailure("DELETE /api/fields/[id]", error);
    return privateJson({ error: "Unable to delete field" }, 503);
  }
}
