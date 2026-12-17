import {
  diseaseRisks,
  marketPrices as seedMarketPrices,
  weatherForecast as mockWeatherForecast,
  weatherStations,
} from "@/mocks";
import type { MarketPrice } from "@/mocks/types";
import type { getDatabase } from "@/lib/database";
import { getLocationFields, getUserFarm } from "@/lib/farms";
import { resolveFarmCoordinates } from "@/lib/locations";
import { ensureUserSoilReadings, normalizeSoilReading } from "@/lib/soil";
import { getForecastForCoords } from "@/lib/weatherCache";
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
  const farm = await getUserFarm(sql, userId);
  const coords = resolveFarmCoordinates(farm);
  const fields = await getLocationFields(sql, userId, coords);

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

  const liveForecast = await getForecastForCoords(coords).catch(() => null);

  return {
    farm,
    fields,
    soilReadings,
    weatherForecast: liveForecast ?? mockWeatherForecast,
    weatherStations,
    diseaseRisks,
    marketPrices,
    recentOutcomes,
  };
}
