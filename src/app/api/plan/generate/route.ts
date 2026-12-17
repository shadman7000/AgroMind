import crypto from "node:crypto";
import { logApiFailure, privateJson } from "@/lib/apiResponse";
import { requireUser } from "@/lib/authGuard";
import { getDatabase } from "@/lib/database";
import { buildFieldState } from "@/lib/agents/fieldState";
import { generateDailyPlan } from "@/lib/agents/orchestrator";
import type { AgentLocale } from "@/lib/agents/types";

const CURRENT_PLAN_ID = "current";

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
    // Empty or omitted JSON body defaults to "en".
  }

  try {
    const sql = await getDatabase();
    const state = await buildFieldState(sql, user.userId);
    const generated = await generateDailyPlan(state, locale);

    await sql`
      INSERT INTO plans (id, user_id, actions)
      VALUES (
        ${CURRENT_PLAN_ID},
        ${user.userId},
        ${JSON.stringify(generated.actions)}::jsonb
      )
      ON CONFLICT (user_id, id)
      DO UPDATE SET
        actions = EXCLUDED.actions,
        updated_at = NOW()
    `;

    const auditId = `audit-${crypto.randomUUID()}`;
    const auditPayload = {
      summary: generated.summary,
      conflicts: generated.conflicts,
      specialists: generated.specialists,
      source: generated.source,
      model: generated.model ?? null,
      locale: generated.locale,
      actionCount: generated.actions.length,
    };

    await sql`
      INSERT INTO decision_audit (id, user_id, event_type, payload)
      VALUES (
        ${auditId},
        ${user.userId},
        'plan_generated',
        ${JSON.stringify(auditPayload)}::jsonb
      )
    `;

    return privateJson({
      actions: generated.actions,
      summary: generated.summary,
      conflicts: generated.conflicts,
      specialists: generated.specialists,
      source: generated.source,
      model: generated.model ?? null,
      locale: generated.locale,
      auditId,
    });
  } catch (error) {
    logApiFailure("POST /api/plan/generate", error);
    return privateJson({ error: "Unable to generate AI plan" }, 503);
  }
}
