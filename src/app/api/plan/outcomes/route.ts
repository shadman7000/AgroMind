import crypto from "node:crypto";
import { logApiFailure, privateJson } from "@/lib/apiResponse";
import { requireUser } from "@/lib/authGuard";
import { getDatabase } from "@/lib/database";
import type { DecisionOutcome, OutcomeRating } from "@/lib/agents/types";

function isValidRating(value: unknown): value is OutcomeRating {
  return value === "helped" || value === "neutral" || value === "hurt";
}

export async function POST(request: Request) {
  const user = await requireUser();
  if (user instanceof Response) return user;

  let actionId = "";
  let actionTitle = "";
  let rating: OutcomeRating;
  let note = "";

  try {
    const body: unknown = await request.json();
    if (typeof body !== "object" || body === null) {
      return privateJson({ error: "Invalid outcome body" }, 400);
    }
    const record = body as Record<string, unknown>;
    if (
      typeof record.actionId !== "string" ||
      !record.actionId.trim() ||
      record.actionId.length > 100 ||
      typeof record.actionTitle !== "string" ||
      !record.actionTitle.trim() ||
      record.actionTitle.length > 300 ||
      !isValidRating(record.rating)
    ) {
      return privateJson({ error: "Invalid outcome data" }, 400);
    }
    if (
      record.note !== undefined &&
      (typeof record.note !== "string" || record.note.length > 500)
    ) {
      return privateJson({ error: "Invalid outcome note" }, 400);
    }

    actionId = record.actionId.trim();
    actionTitle = record.actionTitle.trim();
    rating = record.rating;
    note = typeof record.note === "string" ? record.note.trim() : "";
  } catch {
    return privateJson({ error: "Invalid JSON body" }, 400);
  }

  try {
    const sql = await getDatabase();
    const id = `outcome-${crypto.randomUUID()}`;
    const auditId = `audit-${crypto.randomUUID()}`;

    const rows = await sql`
      INSERT INTO decision_outcomes (id, user_id, action_id, action_title, rating, note)
      VALUES (${id}, ${user.userId}, ${actionId}, ${actionTitle}, ${rating}, ${note})
      RETURNING created_at
    `;

    await sql`
      INSERT INTO decision_audit (id, user_id, event_type, payload)
      VALUES (
        ${auditId},
        ${user.userId},
        'outcome_logged',
        ${JSON.stringify({ actionId, actionTitle, rating, note })}::jsonb
      )
    `;

    const created: DecisionOutcome = {
      id,
      actionId,
      actionTitle,
      rating,
      note,
      createdAt: new Date(
        (rows[0]?.created_at as string | Date | undefined) ?? Date.now(),
      ).toISOString(),
    };

    return privateJson(created, 201);
  } catch (error) {
    logApiFailure("POST /api/plan/outcomes", error);
    return privateJson({ error: "Unable to save outcome" }, 503);
  }
}
