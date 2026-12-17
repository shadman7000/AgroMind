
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
import { logApiFailure, privateJson } from "@/lib/apiResponse";
import { requireUser } from "@/lib/authGuard";
import { getDatabase } from "@/lib/database";
import { parsePlanActions } from "@/lib/farmValidation";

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
      farm,
      fields,
      recentTempHistory,
      diseaseRisks,
      marketPrices,
      todayJobs: jobRows.map((row) => row.data),
      todayPlan: { actions: savedActions },
      weatherForecast,
      weatherStations,
    });
  } catch (error) {
    logApiFailure("GET /api/today", error);
    return privateJson({ error: "Unable to load today's data" }, 503);
  }
}
