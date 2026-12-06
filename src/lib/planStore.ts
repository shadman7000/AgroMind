import type { PlanAction } from "@/mocks/types";

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: { "Content-Type": "application/json", ...init?.headers },
  });
  if (!response.ok) {
    throw new Error(`Plan request failed (${response.status})`);
  }
  return response.json() as Promise<T>;
}

export async function loadPlan() {
  const response = await request<{ actions: PlanAction[] }>("/api/plan", {
    cache: "no-store",
  });
  return response.actions;
}

export function savePlan(actions: PlanAction[]) {
  return request<{ actions: PlanAction[] }>("/api/plan", {
    method: "PUT",
    body: JSON.stringify({ actions }),
  });
}
