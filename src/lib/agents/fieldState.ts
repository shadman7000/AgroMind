import {
  diseaseRisks,
  farm as seedFarm,
  fields as seedFields,
  marketPrices as seedMarketPrices,
  weatherForecast,
  weatherStations,
} from "@/mocks";
import type { Farm, FieldPlot, MarketPrice } from "@/mocks/types";
import type { getDatabase } from "@/lib/database";
import { ensureUserFarm } from "@/lib/farms";
import { ensureUserSoilReadings, normalizeSoilReading } from "@/lib/soil";
import type { DecisionOutcome, FieldState, OutcomeRating } from "./types";

type Database = Awaited<ReturnType<typeof getDatabase>>;

function normalizeRating(value: unknown): OutcomeRating {
  if (value === "helped" || value === "hurt") return value;
  return "neutral";
}

export async function buildFieldState(
  sql: Database,
  userId: string,
): Promise<FieldState> {
  await ensureUserFarm(sql, userId);

  const farmRows = await sql`
    SELECT data FROM farms
    WHERE user_id = ${userId}
    ORDER BY id
    LIMIT 1
  `;
  const farm = (farmRows[0]?.data as Farm | undefined) ?? seedFarm;

  const existingFields = await sql`
    SELECT id FROM fields WHERE user_id = ${userId} LIMIT 1
  `;
  if (existingFields.length === 0) {
    await Promise.all(
      seedFields.map((field) =>
        sql`
          INSERT INTO fields (id, user_id, data)
          VALUES (${field.id}, ${userId}, ${JSON.stringify(field)}::jsonb)
          ON CONFLICT (user_id, id) DO NOTHING
        `,
      ),
    );
  }

  const fieldRows = await sql`
    SELECT data FROM fields WHERE user_id = ${userId} ORDER BY id
  `;
  const fields = fieldRows.map((row) => row.data as FieldPlot);

  await ensureUserSoilReadings(sql, userId);
  const soilRows = await sql`
    SELECT id, field_id, reading_date, data
    FROM soil_readings
    WHERE user_id = ${userId}
    ORDER BY reading_date DESC, id ASC
    LIMIT 10
  `;
  const soilReadings = soilRows.map((row) => normalizeSoilReading(row));

  const existingPrices = await sql`SELECT crop FROM market_prices LIMIT 1`;
  if (existingPrices.length === 0) {
    await Promise.all(
      seedMarketPrices.map((price) =>
        sql`
          INSERT INTO market_prices (crop, data)
          VALUES (${price.crop}, ${JSON.stringify(price)}::jsonb)
          ON CONFLICT (crop) DO NOTHING
        `,
      ),
    );
  }
  const priceRows = await sql`SELECT data FROM market_prices ORDER BY crop`;
  const marketPrices = priceRows.map((row) => row.data as MarketPrice);

  const outcomeRows = await sql`
    SELECT id, action_id, action_title, rating, note, created_at
    FROM decision_outcomes
    WHERE user_id = ${userId}
    ORDER BY created_at DESC
    LIMIT 5
  `;
  const recentOutcomes: DecisionOutcome[] = outcomeRows.map((row) => ({
    id: String(row.id),
    actionId: String(row.action_id),
    actionTitle: String(row.action_title),
    rating: normalizeRating(row.rating),
    note: typeof row.note === "string" ? row.note : "",
    createdAt: new Date(row.created_at as string | Date).toISOString(),
  }));

  return {
    farm,
    fields,
    soilReadings,
    weatherForecast,
    weatherStations,
    diseaseRisks,
    marketPrices,
    recentOutcomes,
  };
}
