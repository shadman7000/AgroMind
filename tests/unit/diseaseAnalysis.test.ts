import { describe, expect, it } from "vitest";
import {
  buildDiseaseFingerprint,
  classifyDiseaseSeverity,
  computeFallbackDiseaseRisks,
  HIGH_DISEASE_RISK_THRESHOLD,
  sanitizePlainText,
} from "@/lib/agents/disease";
import type { Farm, FieldPlot, WeatherDay } from "@/mocks/types";

const baseFarm: Farm = {
  id: "farm-savar",
  name: "Green Delta Plot",
  location: "Savar, Dhaka",
  latitude: 23.858,
  longitude: 90.266,
  crop: "Boro rice & leafy greens",
  greeting: "Dry mornings",
};

const humidForecast: WeatherDay[] = [
  {
    day: "Today",
    tempC: 31,
    humidityPct: 86,
    rainChancePct: 75,
    summary: "Humid with heavy showers ahead",
    highC: 33,
    lowC: 24,
    windKmh: 12,
  },
  {
    day: "Tomorrow",
    tempC: 29,
    humidityPct: 88,
    rainChancePct: 80,
    summary: "Rainy",
    highC: 30,
    lowC: 24,
    windKmh: 14,
  },
];

function makeField(overrides: Partial<FieldPlot>): FieldPlot {
  return {
    id: "f-1",
    name: "Plot A",
    crop: "Boro rice",
    areaAcres: 1.5,
    statusNote: "Healthy",
    moisturePct: 48,
    moistureHistory: [45, 46, 48],
    nitrogen: 30,
    phosphorus: 18,
    potassium: 24,
    ph: 6.2,
    row: 0,
    col: 0,
    ...overrides,
  };
}

describe("disease analysis engine", () => {
  it("uses 70% as the high-risk severity threshold", () => {
    expect(HIGH_DISEASE_RISK_THRESHOLD).toBe(70);
    expect(classifyDiseaseSeverity(70)).toBe("high");
    expect(classifyDiseaseSeverity(69)).toBe("medium");
    expect(classifyDiseaseSeverity(39)).toBe("low");
  });

  it("adapts crop-specific disease risks for rice vs lemon plots", () => {
    const riceResult = computeFallbackDiseaseRisks(
      baseFarm,
      [makeField({ id: "f-rice", crop: "Boro rice" })],
      humidForecast,
      "en",
    );
    const lemonResult = computeFallbackDiseaseRisks(
      { ...baseFarm, id: "farm-sylhet", location: "Sylhet" },
      [makeField({ id: "f-lemon", name: "Lemon Ridge", crop: "Lemon" })],
      humidForecast,
      "en",
    );

    expect(riceResult.risks).toHaveLength(3);
    expect(riceResult.risks[0].name).toContain("Rice");
    expect(riceResult.risks[0].probabilityPct).toBeGreaterThanOrEqual(70);
    expect(riceResult.meta.highRiskCount).toBeGreaterThanOrEqual(1);

    expect(lemonResult.risks).toHaveLength(3);
    expect(lemonResult.risks[0].name).toContain("Citrus");
  });

  it("produces deterministic fingerprints and strips HTML tags", () => {
    const fields = [makeField({ id: "f-1", crop: "Leafy greens" })];
    const fp1 = buildDiseaseFingerprint(baseFarm, fields, humidForecast);
    const fp2 = buildDiseaseFingerprint(baseFarm, fields, humidForecast);
    const fpDifferentCrop = buildDiseaseFingerprint(
      baseFarm,
      [makeField({ id: "f-1", crop: "Potato" })],
      humidForecast,
    );

    expect(fp1).toBe(fp2);
    expect(fp1).not.toBe(fpDifferentCrop);
    expect(sanitizePlainText("Keep <b>greens</b> cool")).toBe("Keep greens cool");
  });
});
