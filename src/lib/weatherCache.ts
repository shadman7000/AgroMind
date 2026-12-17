import {
  diseaseRisks,
  monthlyOutlook,
  weatherStations,
} from "@/mocks";
import { getDatabase } from "@/lib/database";
import type { WeatherDay } from "@/mocks/types";

const LOCATION = "savar";
const CACHE_MINUTES = 30;

export async function getCachedWeather(): Promise<WeatherDay[] | null> {
  const sql = await getDatabase();

  const rows = await sql`
    SELECT forecast, updated_at
    FROM weather_snapshots
    WHERE location = ${LOCATION}
    LIMIT 1
  `;

  if (rows.length === 0) return null;

  const updatedAt = new Date(rows[0].updated_at as string).getTime();
  const ageMinutes = (Date.now() - updatedAt) / 60000;

  if (ageMinutes >= CACHE_MINUTES) return null;

  return rows[0].forecast as WeatherDay[];
}

export async function saveWeatherCache(
  forecast: WeatherDay[],
): Promise<void> {
  const sql = await getDatabase();

  await sql`
    INSERT INTO weather_snapshots (
      location, forecast, stations, monthly_outlook, disease_risks, updated_at
    )
    VALUES (
      ${LOCATION},
      ${JSON.stringify(forecast)}::jsonb,
      ${JSON.stringify(weatherStations)}::jsonb,
      ${JSON.stringify(monthlyOutlook)}::jsonb,
      ${JSON.stringify(diseaseRisks)}::jsonb,
      NOW()
    )
    ON CONFLICT (location)
    DO UPDATE SET
      forecast = EXCLUDED.forecast,
      updated_at = NOW()
  `;
}