
import crypto from "node:crypto";
import { todayPlan, cloneActions } from "@/mocks";
import { logApiFailure, privateJson } from "@/lib/apiResponse";
import { requireUser } from "@/lib/authGuard";
import { getDatabase } from "@/lib/database";
import { parsePlanActions } from "@/lib/farmValidation";
import type { PlanAction } from "@/mocks/types";

const CURRENT_PLAN_ID = "current";

function isValidStatus(value: unknown): value is PlanAction["status"] {
  return value === "pending" || value === "accepted" || value === "rejected";
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const user = await requireUser();
  if (user instanceof Response) return user;

  const { id } = await params;

  if (!id || id.length > 100) {
    return privateJson({ error: "Invalid action ID" }, 400);
  }

  let status: PlanAction["status"];

  try {
    const body: unknown = await request.json();

    if (
      typeof body !== "object" ||
      body === null ||
      !("status" in body) ||
      !isValidStatus(body.status)
    ) {
      return privateJson({ error: "Invalid action status" }, 400);
    }

    status = body.status;
  } catch {
    return privateJson({ error: "Invalid request body" }, 400);
  }

  try {
    const sql = await getDatabase();

    const rows = await sql`
      SELECT actions FROM plans
      WHERE user_id = ${user.userId} AND id = ${CURRENT_PLAN_ID}
      LIMIT 1
    `;

    const actions =
      rows.length > 0
        ? parsePlanActions(rows[0].actions)
        : cloneActions(todayPlan.actions);

    if (!actions) {
      return privateJson({ error: "Stored plan data is invalid" }, 500);
    }

    const targetAction = actions.find((action) => action.id === id);

    if (!targetAction) {
      return privateJson({ error: "Plan action not found" }, 404);
    }

    const updatedActions = actions.map((action) =>
      action.id === id ? { ...action, status } : action,
    );

    await sql`
      INSERT INTO plans (id, user_id, actions)
      VALUES (
        ${CURRENT_PLAN_ID},
        ${user.userId},
        ${JSON.stringify(updatedActions)}::jsonb
      )
      ON CONFLICT (user_id, id)
      DO UPDATE SET
        actions = EXCLUDED.actions,
        updated_at = NOW()
    `;

    const auditId = `audit-${crypto.randomUUID()}`;
    await sql`
      INSERT INTO decision_audit (id, user_id, event_type, payload)
      VALUES (
        ${auditId},
        ${user.userId},
        'action_status_changed',
        ${JSON.stringify({
          actionId: id,
          actionTitle: targetAction.title,
          status,
        })}::jsonb
      )
    `;

    return privateJson({ actions: updatedActions });
  } catch (error) {
    logApiFailure("PATCH /api/plan/actions/:id", error);
    return privateJson({ error: "Unable to update plan action" }, 503);
  }
}
