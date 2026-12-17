import { logApiFailure, privateJson } from "@/lib/apiResponse";
import { requireUser } from "@/lib/authGuard";
import { getDatabase } from "@/lib/database";
import { parsePlanActions } from "@/lib/farmValidation";
import { translatePlanPayload } from "@/lib/agents/orchestrator";
import type {
  AgentLocale,
  ConflictResolution,
  SpecialistReport,
} from "@/lib/agents/types";
import type { PlanAction } from "@/mocks/types";

const CURRENT_PLAN_ID = "current";

type CachedPlanLocale = {
  summary: string;
  specialists: SpecialistReport[];
  conflicts: ConflictResolution[];
  actions: PlanAction[];
};

export async function POST(request: Request) {
  const user = await requireUser();
  if (user instanceof Response) return user;

  let targetLocale: AgentLocale;
  try {
    const body: unknown = await request.json();
    if (
      typeof body !== "object" ||
      body === null ||
      !("locale" in body) ||
      (body.locale !== "en" && body.locale !== "bn")
    ) {
      return privateJson({ error: "Invalid locale" }, 400);
    }
    targetLocale = body.locale;
  } catch {
    return privateJson({ error: "Invalid JSON body" }, 400);
  }

  try {
    const sql = await getDatabase();
    const [planRows, auditRows] = await Promise.all([
      sql`
        SELECT actions FROM plans
        WHERE user_id = ${user.userId} AND id = ${CURRENT_PLAN_ID}
        LIMIT 1
      `,
      sql`
        SELECT id, payload, created_at
        FROM decision_audit
        WHERE user_id = ${user.userId} AND event_type = 'plan_generated'
        ORDER BY created_at DESC
        LIMIT 1
      `,
    ]);

    const actions =
      planRows.length > 0 ? parsePlanActions(planRows[0].actions) : null;
    if (!actions || auditRows.length === 0) {
      return privateJson({
        actions: actions ?? [],
        latestGeneration: null,
        translated: false,
      });
    }

    const auditRow = auditRows[0];
    const payload =
      typeof auditRow.payload === "object" && auditRow.payload !== null
        ? (auditRow.payload as Record<string, unknown>)
        : {};
    const currentLocale: AgentLocale = payload.locale === "bn" ? "bn" : "en";
    const summary =
      typeof payload.summary === "string" ? payload.summary : "";
    const specialists = Array.isArray(payload.specialists)
      ? (payload.specialists as SpecialistReport[])
      : [];
    const conflicts = Array.isArray(payload.conflicts)
      ? (payload.conflicts as ConflictResolution[])
      : [];
    const source = payload.source === "gemini" ? "gemini" : "fallback";
    const model = typeof payload.model === "string" ? payload.model : null;
    const createdAt = new Date(
      auditRow.created_at as string | Date,
    ).toISOString();

    const existingTranslations =
      typeof payload.translations === "object" &&
      payload.translations !== null
        ? (payload.translations as Partial<
            Record<AgentLocale, CachedPlanLocale>
          >)
        : {};

    const updatedTranslations: Partial<Record<AgentLocale, CachedPlanLocale>> = {
      ...existingTranslations,
      [currentLocale]: { summary, specialists, conflicts, actions },
    };

    if (currentLocale === targetLocale) {
      return privateJson({
        actions,
        latestGeneration: {
          summary,
          specialists,
          conflicts,
          source,
          model,
          locale: currentLocale,
          createdAt,
        },
        translated: false,
      });
    }

    const cachedTarget = updatedTranslations[targetLocale];
    let resolved: CachedPlanLocale | null = null;

    if (cachedTarget && Array.isArray(cachedTarget.actions)) {
      const statusById = new Map(actions.map((a) => [a.id, a.status]));
      const mergedCached = cachedTarget.actions.map((a) => ({
        ...a,
        status: statusById.get(a.id) ?? a.status,
      }));
      const validCached = parsePlanActions(mergedCached);
      if (validCached && validCached.length > 0) {
        resolved = {
          summary: cachedTarget.summary,
          specialists: cachedTarget.specialists,
          conflicts: cachedTarget.conflicts,
          actions: validCached,
        };
      }
    }

    if (!resolved) {
      resolved = await translatePlanPayload({
        summary,
        specialists,
        conflicts,
        actions,
        targetLocale,
      });
    }

    if (!resolved) {
      return privateJson({ error: "Unable to translate plan" }, 503);
    }

    updatedTranslations[targetLocale] = resolved;

    const updatedPayload = {
      ...payload,
      summary: resolved.summary,
      specialists: resolved.specialists,
      conflicts: resolved.conflicts,
      locale: targetLocale,
      translations: updatedTranslations,
    };

    await Promise.all([
      sql`
        UPDATE plans
        SET actions = ${JSON.stringify(resolved.actions)}::jsonb,
            updated_at = NOW()
        WHERE user_id = ${user.userId} AND id = ${CURRENT_PLAN_ID}
      `,
      sql`
        UPDATE decision_audit
        SET payload = ${JSON.stringify(updatedPayload)}::jsonb
        WHERE user_id = ${user.userId} AND id = ${String(auditRow.id)}
      `,
    ]);

    return privateJson({
      actions: resolved.actions,
      latestGeneration: {
        summary: resolved.summary,
        specialists: resolved.specialists,
        conflicts: resolved.conflicts,
        source,
        model,
        locale: targetLocale,
        createdAt,
      },
      translated: true,
    });
  } catch (error) {
    logApiFailure("POST /api/plan/translate", error);
    return privateJson({ error: "Unable to translate plan" }, 503);
  }
}
