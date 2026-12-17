import {
  diseaseRisks,
  monthlyOutlook,
  weatherStations,
} from "@/mocks";
import { logApiFailure } from "@/lib/apiResponse";
import { getDatabase } from "@/lib/database";
import type { WeatherDay } from "@/mocks/types";

const DEFAULT_LOCATION = "savar";
const CACHE_MINUTES = 30;

interface OpenMeteoResponse {
  daily: {
    time: string[];
    weather_code: number[];
    temperature_2m_max: number[];
    temperature_2m_min: number[];
    precipitation_probability_max: number[];
    wind_speed_10m_max: number[];
  };
  hourly: {
    time: string[];
    temperature_2m: number[];
    relative_humidity_2m: number[];
  };
}

function average(values: (number | undefined)[]): number | null {
  const valid = values.filter(
    (value): value is number => typeof value === "number",
  );
  if (valid.length === 0) return null;
  return valid.reduce((sum, value) => sum + value, 0) / valid.length;
}

function weatherDescription(code: number): string {
  if (code === 0) return "Clear sky.";
  if (code <= 3) return "Partly cloudy.";
  if (code <= 48) return "Foggy conditions.";
  if (code <= 67) return "Rain or drizzle expected.";
  if (code <= 77) return "Cold or snowy conditions.";
  if (code <= 82) return "Rain showers expected.";
  if (code <= 86) return "Snow showers expected.";
  return "Thunderstorms possible.";
}

export async function getCachedWeather(
  locationKey = DEFAULT_LOCATION,
): Promise<WeatherDay[] | null> {
  const sql = await getDatabase();

  const rows = await sql`
    SELECT forecast, updated_at
    FROM weather_snapshots
    WHERE location = ${locationKey}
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
  locationKey = DEFAULT_LOCATION,
): Promise<void> {
  const sql = await getDatabase();

  await sql`
    INSERT INTO weather_snapshots (
      location, forecast, stations, monthly_outlook, disease_risks, updated_at
    )
    VALUES (
      ${locationKey},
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

export async function getLiveWeatherForCoords(
  latitude: number,
  longitude: number,
): Promise<WeatherDay[] | null> {
  try {
    const url = new URL("https://api.open-meteo.com/v1/forecast");

    url.search = new URLSearchParams({
      latitude: String(latitude),
      longitude: String(longitude),
      daily: [
        "weather_code",
        "temperature_2m_max",
        "temperature_2m_min",
        "precipitation_probability_max",
        "wind_speed_10m_max",
      ].join(","),
      hourly: "temperature_2m,relative_humidity_2m",
      forecast_days: "4",
      timezone: "auto",
    }).toString();

    const response = await fetch(url, {
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });

    if (!response.ok) {
      throw new Error(`Open-Meteo returned ${response.status}`);
    }

    const data: OpenMeteoResponse = await response.json();

    if (!data.daily.time || data.daily.time.length === 0) {
      throw new Error("Open-Meteo returned an empty forecast");
    }

    return data.daily.time.map((date, index) => {
      const matchingIndexes = data.hourly.time.flatMap(
        (time, hourIndex) => (time.startsWith(date) ? [hourIndex] : []),
      );

      const tempC = average(
        matchingIndexes.map(
          (hourIndex) => data.hourly.temperature_2m[hourIndex],
        ),
      );

      const humidityPct = average(
        matchingIndexes.map(
          (hourIndex) => data.hourly.relative_humidity_2m[hourIndex],
        ),
      );

      const highC = data.daily.temperature_2m_max[index] ?? 0;
      const lowC = data.daily.temperature_2m_min[index] ?? 0;

      return {
        day:
          index === 0
            ? "Today"
            : index === 1
              ? "Tomorrow"
              : new Date(`${date}T12:00:00Z`).toLocaleDateString("en-US", {
                  weekday: "short",
                  timeZone: "UTC",
                }),
        tempC: Math.round(tempC ?? (highC + lowC) / 2),
        humidityPct: Math.round(humidityPct ?? 0),
        rainChancePct:
          data.daily.precipitation_probability_max[index] ?? 0,
        summary: weatherDescription(data.daily.weather_code[index] ?? 0),
        highC,
        lowC,
        windKmh: data.daily.wind_speed_10m_max[index] ?? 0,
      };
    });
  } catch (error) {
    logApiFailure("Open-Meteo weather fetch", error);
    return null;
  }
}

export async function getForecastForCoords(coords: {
  latitude: number;
  longitude: number;
  cacheKey: string;
}): Promise<WeatherDay[] | null> {
  let forecast: WeatherDay[] | null = null;

  try {
    forecast = await getCachedWeather(coords.cacheKey);
  } catch (error) {
    logApiFailure("Weather cache read", error);
  }

  if (!forecast) {
    forecast = await getLiveWeatherForCoords(
      coords.latitude,
      coords.longitude,
    );
    if (forecast) {
      try {
        await saveWeatherCache(forecast, coords.cacheKey);
      } catch (error) {
        logApiFailure("Weather cache save", error);
      }
    }
  }

  return forecast;
}
