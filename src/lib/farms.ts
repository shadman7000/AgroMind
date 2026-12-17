import { farm, fields as seedFields } from "@/mocks";
import type { Farm, FieldPlot } from "@/mocks/types";
import type { getDatabase } from "@/lib/database";
import {
  createStarterFieldForLocation,
  DEFAULT_LOCATION,
  DEFAULT_LOCATION_CACHE_KEY,
  getFieldLocationKey,
  resolveFarmCoordinates,
} from "@/lib/locations";
import { upsertFieldSoilSnapshot } from "@/lib/soil";

type Database = Awaited<ReturnType<typeof getDatabase>>;

export async function ensureUserFarm(sql: Database, userId: string) {
  const existing = await sql`
    SELECT 1 FROM farms WHERE user_id = ${userId} LIMIT 1
  `;
  if (existing.length > 0) return;

  await sql`
    INSERT INTO farms (id, user_id, data)
    VALUES (${farm.id}, ${userId}, ${JSON.stringify(farm)}::jsonb)
    ON CONFLICT (user_id, id) DO NOTHING
  `;
}

export async function getUserFarm(sql: Database, userId: string): Promise<Farm> {
  await ensureUserFarm(sql, userId);
  const rows = await sql`
    SELECT data FROM farms
    WHERE user_id = ${userId}
    ORDER BY id
  `;
  const all = rows.map((row) => row.data as Farm);
  return all.find((item) => item.active === true) ?? all[0] ?? farm;
}

export async function listUserFarms(sql: Database, userId: string) {
  await ensureUserFarm(sql, userId);
  const [farmRows, fieldRows] = await Promise.all([
    sql`
      SELECT data FROM farms
      WHERE user_id = ${userId}
      ORDER BY id
    `,
    sql`
      SELECT data FROM fields
      WHERE user_id = ${userId}
    `,
  ]);

  const rawFarms = farmRows.map((row) => row.data as Farm);
  const activeFarm =
    rawFarms.find((item) => item.active === true) ?? rawFarms[0];
  const activeFarmId = activeFarm?.id ?? farm.id;
  const allFields = fieldRows.map((row) => row.data as FieldPlot);

  const farms = rawFarms.map((item) => {
    const coords = resolveFarmCoordinates(item);
    const plotCount = allFields.filter(
      (field) => getFieldLocationKey(field) === coords.cacheKey,
    ).length;
    return {
      ...item,
      active: item.id === activeFarmId,
      plotCount,
    };
  });

  return { activeFarmId, farms };
}

export async function setActiveFarm(
  sql: Database,
  userId: string,
  targetFarmId: string,
) {
  const rows = await sql`
    SELECT id, data FROM farms WHERE user_id = ${userId}
  `;
  await Promise.all(
    rows.map((row) => {
      const id = String(row.id);
      const data = row.data as Farm;
      const next: Farm = { ...data, active: id === targetFarmId };
      return sql`
        UPDATE farms
        SET data = ${JSON.stringify(next)}::jsonb, updated_at = NOW()
        WHERE user_id = ${userId} AND id = ${id}
      `;
    }),
  );
}

export async function getLocationFields(
  sql: Database,
  userId: string,
  coords: { name: string; cacheKey: string },
): Promise<FieldPlot[]> {
  const existingRows = await sql`
    SELECT data FROM fields WHERE user_id = ${userId} ORDER BY id
  `;

  if (
    existingRows.length === 0 &&
    coords.cacheKey === DEFAULT_LOCATION_CACHE_KEY
  ) {
    await Promise.all(
      seedFields.map((field) => {
        const tagged: FieldPlot = {
          ...field,
          locationKey: DEFAULT_LOCATION_CACHE_KEY,
          locationName: DEFAULT_LOCATION.name,
        };
        return sql`
          INSERT INTO fields (id, user_id, data)
          VALUES (${tagged.id}, ${userId}, ${JSON.stringify(tagged)}::jsonb)
          ON CONFLICT (user_id, id) DO NOTHING
        `;
      }),
    );
    const seededRows = await sql`
      SELECT data FROM fields WHERE user_id = ${userId} ORDER BY id
    `;
    return seededRows
      .map((row) => row.data as FieldPlot)
      .filter((f) => getFieldLocationKey(f) === coords.cacheKey);
  }

  const allFields = existingRows.map((row) => row.data as FieldPlot);
  const matching = allFields.filter(
    (f) => getFieldLocationKey(f) === coords.cacheKey,
  );
  if (matching.length > 0) {
    return matching;
  }

  const starter = createStarterFieldForLocation(coords);
  await sql`
    INSERT INTO fields (id, user_id, data)
    VALUES (${starter.id}, ${userId}, ${JSON.stringify(starter)}::jsonb)
    ON CONFLICT (user_id, id) DO NOTHING
  `;
  await upsertFieldSoilSnapshot(sql, userId, starter);
  return [starter];
}
