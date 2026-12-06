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
      WHERE user_id = ${user.userId} AND id = ${CURRENT_PLAN_ID}
      LIMIT 1
    `;
    return privateJson({
      actions: rows.length > 0 ? rows[0].actions : todayPlan.actions,
    });
  } catch (error) {
    logApiFailure("GET /api/plan", error);
    return privateJson({ error: "Unable to load plan" }, 503);
  }
}

export async function PUT(request: Request) {
  const user = await requireUser();
  if (user instanceof Response) return user;

  let actions;
  try {
    const body: unknown = await request.json();
    if (
      typeof body === "object" &&
      body !== null &&
      "reset" in body &&
      body.reset === true
    ) {
      actions = cloneActions(todayPlan.actions);
    } else {
      actions =
        typeof body === "object" && body !== null && "actions" in body
          ? parsePlanActions(body.actions)
          : null;
    }
  } catch {
    return privateJson({ error: "Invalid plan data" }, 400);
  }
  if (!actions) {
    return privateJson({ error: "Invalid plan data" }, 400);
  }

  try {
    const sql = await getDatabase();
    await sql`
      INSERT INTO plans (id, user_id, actions)
      VALUES (${CURRENT_PLAN_ID}, ${user.userId}, ${JSON.stringify(actions)}::jsonb)
      ON CONFLICT (user_id, id)
      DO UPDATE SET actions = EXCLUDED.actions, updated_at = NOW()
    `;
    return privateJson({ actions });
  } catch (error) {
    logApiFailure("PUT /api/plan", error);
    return privateJson({ error: "Unable to save plan" }, 503);
  }
}
