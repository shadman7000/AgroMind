import { diseaseRisks, monthlyOutlook, weatherForecast, weatherStations } from "@/mocks";
import { privateJson, logApiFailure } from "@/lib/apiResponse";
import { requireUser } from "@/lib/authGuard";

export async function GET() {
  try {
    const user = await requireUser();
    if (user instanceof Response) return user;

    return privateJson({ diseaseRisks, monthlyOutlook, weatherForecast, weatherStations });
  } catch (error) {
    logApiFailure("GET /api/weather", error);
    return privateJson({ error: "Unable to fetch weather data" }, 500);
  }
}