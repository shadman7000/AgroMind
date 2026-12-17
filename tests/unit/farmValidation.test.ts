import { describe, expect, it } from "vitest";
import {
  getFieldPlotValidationError,
  parseFieldPlot,
  parsePlanActions,
} from "@/lib/farmValidation";

const validField = {
  id: "field-b",
  name: "Plot B · East",
  crop: "Leafy greens",
  areaAcres: 0.8,
  statusNote: "Soil looks thirsty",
  moisturePct: 28,
  moistureHistory: [42, 39, 36, 34, 32, 30, 28],
  nitrogen: 22,
  phosphorus: 14,
  potassium: 19,
  ph: 6.1,
  row: 1,
  col: 2,
};

describe("farmValidation", () => {
  it("parses a valid FieldPlot", () => {
    expect(parseFieldPlot(validField)).toEqual(validField);
    expect(getFieldPlotValidationError(validField)).toBeNull();
  });

  it("rejects invalid FieldPlot values with clear error messages", () => {
    expect(parseFieldPlot({ ...validField, name: "   " })).toBeNull();
    expect(parseFieldPlot({ ...validField, ph: 15 })).toBeNull();
    expect(parseFieldPlot({ ...validField, areaAcres: 0.05 })).toBeNull();
    expect(parseFieldPlot({ ...validField, moistureHistory: [] })).toBeNull();
    expect(parseFieldPlot({ ...validField, row: 1.5 })).toBeNull();

    expect(getFieldPlotValidationError({ ...validField, ph: 14.5 })).toMatch(/pH/i);
    expect(getFieldPlotValidationError({ ...validField, moisturePct: 105 })).toMatch(
      /Moisture/i,
    );
    expect(getFieldPlotValidationError({ ...validField, areaAcres: 0 })).toMatch(
      /acres/i,
    );
  });

  it("validates PlanAction arrays", () => {
    const validActions = [
      {
        id: "ai-1",
        title: "Water Plot B",
        detail: "Morning soak before 9am.",
        why: "Moisture is low.",
        costBdt: 90,
        expectedBenefit: "Protect yield",
        category: "water",
        status: "pending",
      },
    ];

    expect(parsePlanActions(validActions)).toEqual(validActions);
    expect(
      parsePlanActions([{ ...validActions[0], status: "unknown" }]),
    ).toBeNull();
    expect(
      parsePlanActions([{ ...validActions[0], category: "unknown" }]),
    ).toBeNull();
    expect(
      parsePlanActions([{ ...validActions[0], costBdt: -10 }]),
    ).toBeNull();
    expect(parsePlanActions("not-an-array")).toBeNull();
  });
});
