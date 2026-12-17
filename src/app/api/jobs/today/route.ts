
import { todayJobs } from "@/mocks";
import { logApiFailure, privateJson } from "@/lib/apiResponse";
import { requireUser } from "@/lib/authGuard";
import { getDatabase } from "@/lib/database";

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

    // Insert initial jobs only if they do not already exist.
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

    // Load the saved jobs for this user and date.
    const rows = await sql`
      SELECT data FROM jobs
      WHERE user_id = ${user.userId}
        AND job_date = ${today}
      ORDER BY id
    `;

    return privateJson({
      jobs: rows.map((row) => row.data),
    });
  } catch (error) {
    logApiFailure("GET /api/jobs/today", error);
    return privateJson({ error: "Unable to load today's jobs" }, 503);
  }
}
