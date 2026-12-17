import {
  diseaseRisks,
  monthlyOutlook,
  weatherForecast,
  weatherStations,
} from "@/mocks";
import { privateJson, logApiFailure } from "@/lib/apiResponse";
import { requireUser } from "@/lib/authGuard";
import { getDatabase } from "@/lib/database";
import { getUserFarm } from "@/lib/farms";
import { resolveFarmCoordinates } from "@/lib/locations";
import { getForecastForCoords } from "@/lib/weatherCache";

export async function GET() {
  const user = await requireUser();
  if (user instanceof Response) return user;

  try {
    const sql = await getDatabase();
    const activeFarm = await getUserFarm(sql, user.userId);
    const coords = resolveFarmCoordinates(activeFarm);
    const forecast = await getForecastForCoords(coords);

    const activeForecast = forecast ?? weatherForecast;
    const todayWx = activeForecast[0];
    const stations = weatherStations.map((station, idx) =>
      idx === 0 && todayWx
        ? {
            ...station,
            name: `${coords.name} (Open-Meteo)`,
            distanceKm: 0,
            tempC: todayWx.tempC,
            humidityPct: todayWx.humidityPct,
            updatedLabel: "Live (Open-Meteo)",
            note: `Live forecast node for ${coords.name}.`,
          }
        : station,
    );

    return privateJson({
      location: coords.name,
      latitude: coords.latitude,
      longitude: coords.longitude,
      diseaseRisks,
      monthlyOutlook,
      weatherForecast: activeForecast,
      weatherStations: stations,
    });
  } catch (error) {
    logApiFailure("GET /api/weather", error);
    return privateJson({ error: "Unable to fetch weather data" }, 500);
  }
}
