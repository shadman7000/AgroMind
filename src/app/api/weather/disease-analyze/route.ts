import { weatherForecast } from "@/mocks";
import { logApiFailure, privateJson } from "@/lib/apiResponse";
import { requireUser } from "@/lib/authGuard";
import { getDatabase } from "@/lib/database";
import { getLocationFields, getUserFarm } from "@/lib/farms";
import { resolveFarmCoordinates } from "@/lib/locations";
import { getOrComputeDiseaseAnalysis } from "@/lib/agents/disease";
import type { AgentLocale } from "@/lib/agents/types";
import { getForecastForCoords } from "@/lib/weatherCache";

export async function POST(request: Request) {
  const user = await requireUser();
  if (user instanceof Response) return user;

  let locale: AgentLocale = "en";
  try {
    const body: unknown = await request.json();
    if (
      typeof body === "object" &&
      body !== null &&
      "locale" in body &&
      body.locale === "bn"
    ) {
      locale = "bn";
    }
  } catch {
    // Empty or optional body defaults to English.
  }

  try {
    const sql = await getDatabase();
    const activeFarm = await getUserFarm(sql, user.userId);
    const coords = resolveFarmCoordinates(activeFarm);
    const [locationFields, liveForecast] = await Promise.all([
      getLocationFields(sql, user.userId, coords),
      getForecastForCoords(coords).catch(() => null),
    ]);

    const analysis = await getOrComputeDiseaseAnalysis(
      sql,
      user.userId,
      activeFarm,
      locationFields,
      liveForecast ?? weatherForecast,
      locale,
      { forceRefresh: true },
    );

    return privateJson({
      diseaseRisks: analysis.risks,
      diseaseMeta: analysis.meta,
    });
  } catch (error) {
    logApiFailure("POST /api/weather/disease-analyze", error);
    return privateJson({ error: "Unable to analyze disease risks" }, 500);
  }
}
