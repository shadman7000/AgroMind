
import {
  marketPrices as seedMarketPrices,
  recentTempHistory,
  todayJobs,
  todayPlan,
  weatherForecast,
  weatherStations,
} from "@/mocks";
import { logApiFailure, privateJson } from "@/lib/apiResponse";
import { requireUser } from "@/lib/authGuard";
import { getDatabase } from "@/lib/database";
import { getLocationFields, getUserFarm } from "@/lib/farms";
import { parsePlanActions } from "@/lib/farmValidation";
import { resolveFarmCoordinates } from "@/lib/locations";
import { getOrComputeDiseaseAnalysis } from "@/lib/agents/disease";
import type { AgentLocale } from "@/lib/agents/types";
import { getForecastForCoords } from "@/lib/weatherCache";

const CURRENT_PLAN_ID = "current";

function getTodayDate() {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Dhaka",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());

  const year = parts.find((part) => part.type === "year")?.value;
  const month = parts.find((part) => part.type === "month")?.value;
  const day = parts.find((part) => part.type === "day")?.value;

  return `${year}-${month}-${day}`;
}

export async function GET(request?: Request) {
  const user = await requireUser();
  if (user instanceof Response) return user;

  const locale: AgentLocale =
    request && new URL(request.url).searchParams.get("locale") === "bn"
      ? "bn"
      : "en";

  try {
    const sql = await getDatabase();
    const today = getTodayDate();

    const activeFarm = await getUserFarm(sql, user.userId);
    const coords = resolveFarmCoordinates(activeFarm);
    const locationFields = await getLocationFields(sql, user.userId, coords);

    const existingPrices = await sql`
      SELECT crop FROM market_prices LIMIT 1
    `;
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

    const marketPriceRows = await sql`
      SELECT data FROM market_prices
      ORDER BY crop
    `;

    // Seed today's jobs without overwriting existing records.
    for (const job of todayJobs) {
      await sql`
        INSERT INTO jobs (id, user_id, job_date, data)
        VALUES (
          ${job.id},
          ${user.userId},
          ${today},
          ${JSON.stringify(job)}::jsonb
        )
        ON CONFLICT (user_id, job_date, id)
        DO NOTHING
      `;
    }

    // Retrieve saved jobs.
    const jobRows = await sql`
      SELECT data FROM jobs
      WHERE user_id = ${user.userId}
        AND job_date = ${today}
      ORDER BY id
    `;

    // Retrieve saved plan actions.
    const planRows = await sql`
      SELECT actions FROM plans
      WHERE user_id = ${user.userId}
        AND id = ${CURRENT_PLAN_ID}
      LIMIT 1
    `;

    const savedActions =
      planRows.length > 0
        ? parsePlanActions(planRows[0].actions)
        : todayPlan.actions;

    if (!savedActions) {
      return privateJson({ error: "Stored plan data is invalid" }, 500);
    }

    let liveForecast = null;
    try {
      liveForecast = await getForecastForCoords(coords);
    } catch (error) {
      logApiFailure("Today weather read", error);
    }

    const activeForecast = liveForecast ?? weatherForecast;
    const diseaseAnalysis = await getOrComputeDiseaseAnalysis(
      sql,
      user.userId,
      activeFarm,
      locationFields,
      activeForecast,
      locale,
    );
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
      farm: activeFarm,
      fields: locationFields,
      recentTempHistory,
      diseaseRisks: diseaseAnalysis.risks,
      diseaseMeta: diseaseAnalysis.meta,
      marketPrices: marketPriceRows.map((row) => row.data),
      todayJobs: jobRows.map((row) => row.data),
      todayPlan: { actions: savedActions },
      weatherForecast: activeForecast,
      weatherStations: stations,
    });
  } catch (error) {
    logApiFailure("GET /api/today", error);
    return privateJson({ error: "Unable to load today's data" }, 503);
  }
}
