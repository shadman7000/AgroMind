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

export async function GET() {
  const user = await requireUser();
  if (user instanceof Response) return user;

  // TODO: Replace mock data with real database or external API logic.
  return privateJson({
    farm,
    fields,
    recentTempHistory,
    diseaseRisks,
    marketPrices,
    todayJobs,
    todayPlan: { actions: todayPlan.actions },
    weatherForecast,
    weatherStations,
  });
}
