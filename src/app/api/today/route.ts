
import {
  diseaseRisks,
  farm as seedFarm,
  fields as seedFields,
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
import { ensureUserFarm } from "@/lib/farms";
import { parsePlanActions } from "@/lib/farmValidation";
import { getCachedWeather } from "@/lib/weatherCache";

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

export async function GET() {
  const user = await requireUser();
  if (user instanceof Response) return user;

  try {
    const sql = await getDatabase();
    const today = getTodayDate();

    let cachedWeather = null;
    try {
      cachedWeather = await getCachedWeather();
    } catch (error) {
      logApiFailure("Today weather cache read", error);
    }

    await ensureUserFarm(sql, user.userId);

    const farmRows = await sql`
      SELECT data FROM farms
      WHERE user_id = ${user.userId}
      ORDER BY id
      LIMIT 1
    `;

    const existingFields = await sql`
      SELECT id FROM fields WHERE user_id = ${user.userId} LIMIT 1
    `;
    if (existingFields.length === 0) {
      await Promise.all(
        seedFields.map((field) =>
          sql`
            INSERT INTO fields (id, user_id, data)
            VALUES (${field.id}, ${user.userId}, ${JSON.stringify(field)}::jsonb)
            ON CONFLICT (user_id, id) DO NOTHING
          `,
        ),
      );
    }

    const fieldRows = await sql`
      SELECT data FROM fields
      WHERE user_id = ${user.userId}
      ORDER BY id
    `;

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

    return privateJson({
      farm: farmRows[0]?.data ?? seedFarm,
      fields: fieldRows.map((row) => row.data),
      recentTempHistory,
      diseaseRisks,
      marketPrices: marketPriceRows.map((row) => row.data),
      todayJobs: jobRows.map((row) => row.data),
      todayPlan: { actions: savedActions },
      weatherForecast: cachedWeather ?? weatherForecast,
      weatherStations,
    });
  } catch (error) {
    logApiFailure("GET /api/today", error);
    return privateJson({ error: "Unable to load today's data" }, 503);
  }
}
