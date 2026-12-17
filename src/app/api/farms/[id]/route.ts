import { logApiFailure, privateJson } from "@/lib/apiResponse";
import { requireUser } from "@/lib/authGuard";
import { getDatabase } from "@/lib/database";
import { ensureUserFarm, setActiveFarm } from "@/lib/farms";
import { isValidCoordinates } from "@/lib/locations";
import type { Farm } from "@/mocks/types";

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

export async function PATCH(request: Request, { params }: RouteContext) {
  const user = await requireUser();
  if (user instanceof Response) return user;
  const { id } = await params;

  if (!id.trim() || id.length > 100) {
    return privateJson({ error: "Invalid farm ID" }, 400);
  }

  let hasLocation = false;
  let location = "";
  let latitude = 0;
  let longitude = 0;
  let name: string | undefined;
  let crop: string | undefined;
  let activeFlag: boolean | undefined;

  try {
    const body: unknown = await request.json();
    if (typeof body !== "object" || body === null) {
      return privateJson({ error: "Invalid farm update payload" }, 400);
    }
    const record = body as Record<string, unknown>;

    if (record.active !== undefined) {
      if (typeof record.active !== "boolean") {
        return privateJson({ error: "Invalid active flag" }, 400);
      }
      activeFlag = record.active;
    }

    if (record.name !== undefined) {
      if (
        typeof record.name !== "string" ||
        !record.name.trim() ||
        record.name.length > 120
      ) {
        return privateJson({ error: "Invalid farm name" }, 400);
      }
      name = record.name.trim();
    }

    if (record.crop !== undefined) {
      if (
        typeof record.crop !== "string" ||
        !record.crop.trim() ||
        record.crop.length > 120
      ) {
        return privateJson({ error: "Invalid crop name" }, 400);
      }
      crop = record.crop.trim();
    }

    if (
      record.location !== undefined ||
      record.latitude !== undefined ||
      record.longitude !== undefined
    ) {
      if (
        typeof record.location !== "string" ||
        !record.location.trim() ||
        record.location.length > 160 ||
        !isValidCoordinates(record.latitude, record.longitude)
      ) {
        return privateJson({ error: "Invalid location or coordinates" }, 400);
      }
      hasLocation = true;
      location = record.location.trim();
      latitude = Number((record.latitude as number).toFixed(4));
      longitude = Number((record.longitude as number).toFixed(4));
    }

    if (
      !hasLocation &&
      name === undefined &&
      crop === undefined &&
      activeFlag === undefined
    ) {
      return privateJson({ error: "At least one farm update is required" }, 400);
    }
  } catch {
    return privateJson({ error: "Invalid JSON body" }, 400);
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

    const existing = rows[0].data as Farm;
    const updated: Farm = {
      ...existing,
      ...(name !== undefined ? { name } : {}),
      ...(crop !== undefined ? { crop } : {}),
      ...(hasLocation ? { location, latitude, longitude } : {}),
      ...(activeFlag !== undefined ? { active: activeFlag } : {}),
    };

    await sql`
      UPDATE farms
      SET data = ${JSON.stringify(updated)}::jsonb, updated_at = NOW()
      WHERE user_id = ${user.userId} AND id = ${id}
    `;

    if (activeFlag === true) {
      await setActiveFarm(sql, user.userId, id);
    }

    return privateJson(updated);
  } catch (error) {
    logApiFailure("PATCH /api/farms/[id]", error);
    return privateJson({ error: "Unable to update farm" }, 503);
  }
}

export async function DELETE(_request: Request, { params }: RouteContext) {
  const user = await requireUser();
  if (user instanceof Response) return user;
  const { id } = await params;

  if (!id.trim() || id.length > 100) {
    return privateJson({ error: "Invalid farm ID" }, 400);
  }

  try {
    const sql = await getDatabase();
    await ensureUserFarm(sql, user.userId);

    const allRows = await sql`
      SELECT id, data FROM farms
      WHERE user_id = ${user.userId}
      ORDER BY id
    `;
    const target = allRows.find((row) => String(row.id) === id);
    if (!target) {
      return privateJson({ error: "Farm not found" }, 404);
    }
    if (allRows.length <= 1) {
      return privateJson({ error: "At least one farm must remain" }, 409);
    }

    await sql`
      DELETE FROM farms WHERE user_id = ${user.userId} AND id = ${id}
    `;

    const remaining = allRows.filter((row) => String(row.id) !== id);
    const activeRemaining = remaining.find(
      (row) => (row.data as Farm).active === true,
    );
    const nextActiveId = activeRemaining
      ? String(activeRemaining.id)
      : String(remaining[0].id);

    if (!activeRemaining) {
      await setActiveFarm(sql, user.userId, nextActiveId);
    }

    return privateJson({ success: true, activeFarmId: nextActiveId });
  } catch (error) {
    logApiFailure("DELETE /api/farms/[id]", error);
    return privateJson({ error: "Unable to delete farm" }, 503);
  }
}
