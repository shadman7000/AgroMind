
import { cloneActions, todayPlan } from "@/mocks";
import { logApiFailure, privateJson } from "@/lib/apiResponse";
import { requireUser } from "@/lib/authGuard";
import { getDatabase } from "@/lib/database";
import { parsePlanActions } from "@/lib/farmValidation";

const CURRENT_PLAN_ID = "current";

export async function GET() {
  const user = await requireUser();
  if (user instanceof Response) return user;

  try {
    const sql = await getDatabase();

    const rows = await sql`
      SELECT actions FROM plans
      WHERE user_id = ${user.userId}
        AND id = ${CURRENT_PLAN_ID}
      LIMIT 1
    `;

    if (rows.length === 0) {
      return privateJson({
        actions: cloneActions(todayPlan.actions),
      });
    }

    const actions = parsePlanActions(rows[0].actions);

    if (!actions) {
      return privateJson({ error: "Stored plan data is invalid" }, 500);
    }

    return privateJson({ actions });
  } catch (error) {
    logApiFailure("GET /api/plan/today", error);
    return privateJson({ error: "Unable to load plan" }, 503);
  }
}
