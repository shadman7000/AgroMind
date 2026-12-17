import crypto from "node:crypto";
import { logApiFailure, privateJson } from "@/lib/apiResponse";
import { requireUser } from "@/lib/authGuard";
import { getDatabase } from "@/lib/database";
import {
  ensureUserFarm,
  getLocationFields,
  listUserFarms,
  setActiveFarm,
} from "@/lib/farms";
import { isValidCoordinates, resolveFarmCoordinates } from "@/lib/locations";
import type { Farm } from "@/mocks/types";

export async function GET() {
  const user = await requireUser();
  if (user instanceof Response) return user;

  try {
    const sql = await getDatabase();
    const result = await listUserFarms(sql, user.userId);
    return privateJson(result);
  } catch (error) {
    logApiFailure("GET /api/farms", error);
    return privateJson({ error: "Unable to load farms" }, 503);
  }
}

export async function POST(request: Request) {
  const user = await requireUser();
  if (user instanceof Response) return user;

  let name = "";
  let location = "";
  let crop = "Mixed crops";
  let latitude = 0;
  let longitude = 0;

  try {
    const body: unknown = await request.json();
    if (typeof body !== "object" || body === null) {
      return privateJson({ error: "Invalid farm body" }, 400);
    }
    const record = body as Record<string, unknown>;
    if (
      typeof record.name !== "string" ||
      !record.name.trim() ||
      record.name.length > 120 ||
      typeof record.location !== "string" ||
      !record.location.trim() ||
      record.location.length > 160 ||
      !isValidCoordinates(record.latitude, record.longitude)
    ) {
      return privateJson({ error: "Invalid farm details or coordinates" }, 400);
    }
    if (
      record.crop !== undefined &&
      (typeof record.crop !== "string" || record.crop.length > 120)
    ) {
      return privateJson({ error: "Invalid crop name" }, 400);
    }

    name = record.name.trim();
    location = record.location.trim();
    crop =
      typeof record.crop === "string" && record.crop.trim()
        ? record.crop.trim()
        : "Mixed crops";
    latitude = Number((record.latitude as number).toFixed(4));
    longitude = Number((record.longitude as number).toFixed(4));
  } catch {
    return privateJson({ error: "Invalid JSON body" }, 400);
  }

  try {
    const sql = await getDatabase();
    await ensureUserFarm(sql, user.userId);

    const newFarm: Farm = {
      id: `farm-${crypto.randomUUID()}`,
      name,
      location,
      latitude,
      longitude,
      active: true,
      crop,
      greeting: `Good morning — check today's readings for ${name}.`,
    };

    await sql`
      INSERT INTO farms (id, user_id, data)
      VALUES (${newFarm.id}, ${user.userId}, ${JSON.stringify(newFarm)}::jsonb)
    `;
    await setActiveFarm(sql, user.userId, newFarm.id);
    await getLocationFields(sql, user.userId, resolveFarmCoordinates(newFarm));

    return privateJson({ farm: newFarm, activeFarmId: newFarm.id }, 201);
  } catch (error) {
    logApiFailure("POST /api/farms", error);
    return privateJson({ error: "Unable to create farm" }, 503);
  }
}
