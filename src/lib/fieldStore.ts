import { fields as seedFields } from "@/mocks";
import type { FieldPlot } from "@/mocks/types";

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: { "Content-Type": "application/json", ...init?.headers },
  });
  if (!response.ok) {
    throw new Error(`Fields request failed (${response.status})`);
  }
  return response.json() as Promise<T>;
}

export function loadFields() {
  return request<FieldPlot[]>("/api/fields", { cache: "no-store" });
}

export function createField(field: FieldPlot) {
  return request<FieldPlot>("/api/fields", {
    method: "POST",
    body: JSON.stringify(field),
  });
}

export function saveField(field: FieldPlot) {
  return request<FieldPlot>(`/api/fields/${encodeURIComponent(field.id)}`, {
    method: "PUT",
    body: JSON.stringify(field),
  });
}

export function deleteField(id: string) {
  return request<{ success: true }>(`/api/fields/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}

export function resetFields() {
  return request<FieldPlot[]>("/api/fields", {
    method: "PUT",
    body: JSON.stringify({ fields: seedFields }),
  });
}

export function createEmptyField(index: number): FieldPlot {
  const id = `field-${crypto.randomUUID()}`;
  return {
    id,
    name: `Plot ${String.fromCharCode(65 + (index % 26))}`,
    crop: "Leafy greens",
    areaAcres: 1,
    statusNote: "New plot — update readings",
    moisturePct: 40,
    moistureHistory: [40, 40, 40, 40, 40, 40, 40],
    nitrogen: 25,
    phosphorus: 15,
    potassium: 20,
    ph: 6.3,
    row: 2,
    col: 2,
  };
}
