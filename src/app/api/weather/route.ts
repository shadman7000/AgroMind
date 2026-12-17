
import {
  diseaseRisks,
  monthlyOutlook,
  weatherForecast,
  weatherStations,
} from "@/mocks";
import { privateJson, logApiFailure } from "@/lib/apiResponse";
import { requireUser } from "@/lib/authGuard";
import {
  getCachedWeather,
  saveWeatherCache,
} from "@/lib/weatherCache";
import type { WeatherDay } from "@/mocks/types";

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

async function getLiveWeather(): Promise<WeatherDay[] | null> {
  try {
    const url = new URL("https://api.open-meteo.com/v1/forecast");

    url.search = new URLSearchParams({
      latitude: "23.8583",
      longitude: "90.2667",
      daily: [
        "weather_code",
        "temperature_2m_max",
        "temperature_2m_min",
        "precipitation_probability_max",
        "wind_speed_10m_max",
      ].join(","),
      hourly: "temperature_2m,relative_humidity_2m",
      forecast_days: "4",
      timezone: "Asia/Dhaka",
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
              : new Date(`${date}T12:00:00`).toLocaleDateString("en-US", {
                  weekday: "short",
                  timeZone: "Asia/Dhaka",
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

export async function GET() {
  const user = await requireUser();
  if (user instanceof Response) return user;

  try {
    let forecast: WeatherDay[] | null = null;

    try {
      forecast = await getCachedWeather();
    } catch (error) {
      logApiFailure("Weather cache read", error);
    }

    if (!forecast) {
      forecast = await getLiveWeather();

      if (forecast) {
        try {
          await saveWeatherCache(forecast);
        } catch (error) {
          logApiFailure("Weather cache save", error);
        }
      }
    }

    return privateJson({
      diseaseRisks,
      monthlyOutlook,
      weatherForecast: forecast ?? weatherForecast,
      weatherStations,
    });
  } catch (error) {
    logApiFailure("GET /api/weather", error);
    return privateJson({ error: "Unable to fetch weather data" }, 500);
  }
}
