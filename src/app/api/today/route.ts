import {
  diseaseRisks,
  farm,
  fields,
  marketPrices,
  recentTempHistory,
  todayJobs,
  todayPlan,
  weatherForecast,
  weatherStations,
} from "@/mocks";
import { privateJson } from "@/lib/apiResponse";
import { requireUser } from "@/lib/authGuard";
import { getCachedWeather } from "@/lib/weatherCache";

export async function GET() {
  const user = await requireUser();
  if (user instanceof Response) return user;
  let cachedWeather = null;

  try {
    cachedWeather = await getCachedWeather();
  } catch (error) {
    console.error("Today weather cache read failed:", error);
  }
  // TODO: Replace mock data with real database or external API logic.
  return privateJson({
    farm,
    fields,
    recentTempHistory,
    diseaseRisks,
    marketPrices,
    todayJobs,
    todayPlan: { actions: todayPlan.actions },
    weatherForecast: cachedWeather ?? weatherForecast,
    weatherStations,
  });
}
