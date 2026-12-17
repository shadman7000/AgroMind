import { logApiFailure, privateJson } from "@/lib/apiResponse";
import { requireUser } from "@/lib/authGuard";
import { getDatabase } from "@/lib/database";
import type {
  AuditEntry,
  ConflictResolution,
  DecisionOutcome,
  OutcomeRating,
  SpecialistReport,
} from "@/lib/agents/types";

function normalizeRating(value: unknown): OutcomeRating {
  if (value === "helped" || value === "hurt") return value;
  return "neutral";
}

function normalizeEventType(value: unknown): AuditEntry["eventType"] {
  if (value === "plan_generated" || value === "outcome_logged") return value;
  return "action_status_changed";
}

export async function GET() {
  const user = await requireUser();
  if (user instanceof Response) return user;

  try {
    const sql = await getDatabase();

    const [auditRows, outcomeRows] = await Promise.all([
      sql`
        SELECT id, event_type, payload, created_at
        FROM decision_audit
        WHERE user_id = ${user.userId}
        ORDER BY created_at DESC
        LIMIT 15
      `,
      sql`
        SELECT id, action_id, action_title, rating, note, created_at
        FROM decision_outcomes
        WHERE user_id = ${user.userId}
        ORDER BY created_at DESC
        LIMIT 10
      `,
    ]);

    const audit: AuditEntry[] = auditRows.map((row) => ({
      id: String(row.id),
      eventType: normalizeEventType(row.event_type),
      payload:
        typeof row.payload === "object" && row.payload !== null
          ? (row.payload as Record<string, unknown>)
          : {},
      createdAt: new Date(row.created_at as string | Date).toISOString(),
    }));

    const outcomes: DecisionOutcome[] = outcomeRows.map((row) => ({
      id: String(row.id),
      actionId: String(row.action_id),
      actionTitle: String(row.action_title),
      rating: normalizeRating(row.rating),
      note: typeof row.note === "string" ? row.note : "",
      createdAt: new Date(row.created_at as string | Date).toISOString(),
    }));

    const latestGenEntry = audit.find((entry) => entry.eventType === "plan_generated");
    const latestGeneration = latestGenEntry
      ? {
          summary:
            typeof latestGenEntry.payload.summary === "string"
              ? latestGenEntry.payload.summary
              : "",
          conflicts: Array.isArray(latestGenEntry.payload.conflicts)
            ? (latestGenEntry.payload.conflicts as ConflictResolution[])
            : [],
          specialists: Array.isArray(latestGenEntry.payload.specialists)
            ? (latestGenEntry.payload.specialists as SpecialistReport[])
            : [],
          source:
            latestGenEntry.payload.source === "gemini" ? "gemini" : "fallback",
          model:
            typeof latestGenEntry.payload.model === "string"
              ? latestGenEntry.payload.model
              : null,
          locale: latestGenEntry.payload.locale === "bn" ? "bn" : "en",
          createdAt: latestGenEntry.createdAt,
        }
      : null;

    return privateJson({
      latestGeneration,
      audit,
      outcomes,
    });
  } catch (error) {
    logApiFailure("GET /api/plan/audit", error);
    return privateJson({ error: "Unable to load plan audit history" }, 503);
  }
}
