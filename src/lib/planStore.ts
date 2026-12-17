
import { apiRequest } from "@/lib/apiClient";
import type {
  AgentLocale,
  AuditEntry,
  ConflictResolution,
  DecisionOutcome,
  OutcomeRating,
  SpecialistReport,
} from "@/lib/agents/types";
import type { PlanAction } from "@/mocks/types";

export type LatestGenerationMeta = {
  summary: string;
  conflicts: ConflictResolution[];
  specialists: SpecialistReport[];
  source: "gemini" | "fallback";
  model: string | null;
  locale?: AgentLocale;
  createdAt?: string;
};

export type GeneratePlanResponse = LatestGenerationMeta & {
  actions: PlanAction[];
  auditId: string;
};

export type PlanAuditResponse = {
  latestGeneration: LatestGenerationMeta | null;
  audit: AuditEntry[];
  outcomes: DecisionOutcome[];
};

export async function loadPlan() {
  const response = await apiRequest<{ actions: PlanAction[] }>("/api/plan/today", {
    cache: "no-store",
  });
  return response.actions;
}

export function generatePlan(locale: AgentLocale = "en") {
  return apiRequest<GeneratePlanResponse>("/api/plan/generate", {
    method: "POST",
    body: JSON.stringify({ locale }),
  });
}

export function translatePlan(locale: AgentLocale) {
  return apiRequest<{
    actions: PlanAction[];
    latestGeneration: LatestGenerationMeta | null;
    translated: boolean;
  }>("/api/plan/translate", {
    method: "POST",
    body: JSON.stringify({ locale }),
  });
}

export function loadPlanAudit() {
  return apiRequest<PlanAuditResponse>("/api/plan/audit", {
    cache: "no-store",
  });
}

export function logPlanOutcome(input: {
  actionId: string;
  actionTitle: string;
  rating: OutcomeRating;
  note?: string;
}) {
  return apiRequest<DecisionOutcome>("/api/plan/outcomes", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function updatePlanAction(
  id: string,
  status: PlanAction["status"],
) {
  return apiRequest<{ actions: PlanAction[] }>(
    `/api/plan/actions/${encodeURIComponent(id)}`,
    {
      method: "PATCH",
      body: JSON.stringify({ status }),
    },
  );
}

export function savePlan(actions: PlanAction[]) {
  return apiRequest<{ actions: PlanAction[] }>("/api/plan", {
    method: "PUT",
    body: JSON.stringify({ actions }),
  });
}

export async function resetPlan() {
  const response = await apiRequest<{ actions: PlanAction[] }>("/api/plan", {
    method: "PUT",
    body: JSON.stringify({ reset: true }),
  });
  return response.actions;
}
