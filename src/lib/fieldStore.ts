import { apiRequest } from "@/lib/apiClient";
import type { FieldPlot } from "@/mocks/types";

export function loadFields() {
  return apiRequest<FieldPlot[]>("/api/fields", { cache: "no-store" });
}

export function createField(field: FieldPlot) {
  return apiRequest<FieldPlot>("/api/fields", {
    method: "POST",
    body: JSON.stringify(field),
  });
}

export function saveField(field: FieldPlot) {
  const { id, ...updates } = field;
  return apiRequest<FieldPlot>(`/api/fields/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify(updates),
  });
}

export function deleteField(id: string) {
  return apiRequest<{ success: true }>(`/api/fields/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}

export function resetFields() {
  return apiRequest<FieldPlot[]>("/api/fields", {
    method: "PUT",
    body: JSON.stringify({ reset: true }),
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
