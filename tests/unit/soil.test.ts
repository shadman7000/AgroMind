import { describe, expect, it } from "vitest";
import { buildSoilNote, normalizeSoilReading } from "@/lib/soil";

describe("soil helpers", () => {
  it("preserves non-empty notes and builds observations when empty", () => {
    expect(
      buildSoilNote({
        moisturePct: 25,
        ph: 6.2,
        nitrogen: 30,
        phosphorus: 20,
        potassium: 25,
        note: "Custom farmer observation.",
      }),
    ).toBe("Custom farmer observation.");

    const generated = buildSoilNote({
      moisturePct: 24,
      ph: 5.1,
      nitrogen: 15,
      phosphorus: 18,
      potassium: 22,
    });
    expect(generated).toContain("Soil moisture is low");
    expect(generated).toContain("soil is acidic");
    expect(generated).toContain("nitrogen may need attention");
  });

  it("normalizes database rows with Date or string reading_date", () => {
    const normalized = normalizeSoilReading(
      {
        id: "s1",
        field_id: "field-b",
        reading_date: new Date("2026-10-30T00:00:00Z"),
        data: {
          fieldName: "Plot B · East",
          nitrogen: 22,
          phosphorus: 14,
          potassium: 19,
          moisturePct: 28,
          ph: 6.1,
          note: "Moisture dropped.",
        },
      },
      "Plot B · Lemon",
    );

    expect(normalized).toEqual({
      id: "s1",
      fieldId: "field-b",
      fieldName: "Plot B · Lemon",
      date: "2026-10-30",
      nitrogen: 22,
      phosphorus: 14,
      potassium: 19,
      moisturePct: 28,
      ph: 6.1,
      note: "Moisture dropped.",
    });
  });
});
