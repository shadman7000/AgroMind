import type { FieldPlot, PlanAction } from "@/mocks/types";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isText(value: unknown, maxLength: number): value is string {
  return typeof value === "string" && value.trim().length > 0 && value.length <= maxLength;
}

function isNumber(
  value: unknown,
  min = 0,
  max = Number.POSITIVE_INFINITY,
): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= min && value <= max;
}

function isNumberArray(value: unknown): value is number[] {
  return (
    Array.isArray(value) &&
    value.length > 0 &&
    value.length <= 90 &&
    value.every((reading) => isNumber(reading, 0, 100))
  );
}

function isPlanCategory(value: unknown): value is PlanAction["category"] {
  return (
    value === "water" ||
    value === "fertilizer" ||
    value === "pest" ||
    value === "harvest" ||
    value === "monitor"
  );
}

function isPlanStatus(value: unknown): value is PlanAction["status"] {
  return value === "pending" || value === "accepted" || value === "rejected";
}

export function parseFieldPlot(value: unknown): FieldPlot | null {
  if (!isRecord(value)) return null;
  const { id, name, crop, areaAcres, statusNote, moisturePct, moistureHistory, nitrogen,
    phosphorus, potassium, ph, row, col } = value;

  if (
    !isText(id, 100) ||
    !isText(name, 120) ||
    !isText(crop, 120) ||
    !isText(statusNote, 300) ||
    !isNumber(areaAcres, 0.1) ||
    !isNumber(moisturePct, 0, 100) ||
    !isNumberArray(moistureHistory) ||
    !isNumber(nitrogen) ||
    !isNumber(phosphorus) ||
    !isNumber(potassium) ||
    !isNumber(ph, 0, 14) ||
    !Number.isInteger(row) ||
    !Number.isInteger(col) ||
    !isNumber(row, 1) ||
    !isNumber(col, 1)
  ) {
    return null;
  }

  return {
    id,
    name,
    crop,
    areaAcres,
    statusNote,
    moisturePct,
    moistureHistory,
    nitrogen,
    phosphorus,
    potassium,
    ph,
    row,
    col,
  };
}

export function getFieldPlotValidationError(value: unknown): string | null {
  if (!isRecord(value)) return "Field data must be a JSON object.";
  if (!isText(value.id, 100)) {
    return "Field ID must be a non-empty string of at most 100 characters.";
  }
  if (!isText(value.name, 120)) {
    return "Name must be a non-empty string of at most 120 characters.";
  }
  if (!isText(value.crop, 120)) {
    return "Crop must be a non-empty string of at most 120 characters.";
  }
  if (!isNumber(value.areaAcres, 0.1)) {
    return "Area must be a number greater than or equal to 0.1 acres.";
  }
  if (!isText(value.statusNote, 300)) {
    return "Status note must be a non-empty string of at most 300 characters.";
  }
  if (!isNumber(value.moisturePct, 0, 100)) {
    return "Moisture must be a number from 0 to 100.";
  }
  if (!isNumberArray(value.moistureHistory)) {
    return "Moisture history must contain 1 to 90 values from 0 to 100.";
  }
  if (!isNumber(value.nitrogen)) return "Nitrogen must be a non-negative number.";
  if (!isNumber(value.phosphorus)) return "Phosphorus must be a non-negative number.";
  if (!isNumber(value.potassium)) return "Potassium must be a non-negative number.";
  if (!isNumber(value.ph, 0, 14)) return "Soil pH must be a number from 0 to 14.";
  if (
    !Number.isInteger(value.row) ||
    !isNumber(value.row, 1) ||
    !Number.isInteger(value.col) ||
    !isNumber(value.col, 1)
  ) {
    return "Field row and column must be positive integers.";
  }
  return null;
}

export function parsePlanActions(value: unknown): PlanAction[] | null {
  if (!Array.isArray(value) || value.length > 100) return null;
  const actions: PlanAction[] = [];

  for (const action of value) {
    if (!isRecord(action)) return null;
    const { id, title, detail, why, costBdt, expectedBenefit, category, status } = action;

    if (
      !isText(id, 100) ||
      !isText(title, 300) ||
      !isText(detail, 2000) ||
      !isText(why, 2000) ||
      !isNumber(costBdt) ||
      !isText(expectedBenefit, 500) ||
      !isPlanCategory(category) ||
      !isPlanStatus(status)
    ) {
      return null;
    }

    actions.push({
      id,
      title,
      detail,
      why,
      costBdt,
      expectedBenefit,
      category,
      status,
    });
  }

  return actions;
}
