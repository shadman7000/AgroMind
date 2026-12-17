
import { apiRequest } from "@/lib/apiClient";
import type { PlanAction } from "@/mocks/types";

export async function loadPlan() {
  const response = await apiRequest<{ actions: PlanAction[] }>("/api/plan/today", {
    cache: "no-store",
  });
  return response.actions;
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
