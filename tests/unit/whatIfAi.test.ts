import { describe, expect, it } from "vitest";
import {
  buildFallbackWhatIfAiAnalysis,
  buildWhatIfFingerprint,
} from "@/lib/agents/whatIfAi";
import type { FieldState } from "@/lib/agents/types";
import { evaluateWhatIf } from "@/mocks";
import type { WhatIfControls } from "@/mocks/types";

const sampleState: FieldState = {
  farm: {
    id: "farm-rajshahi",
    name: "Padma Mango & Rice",
    location: "Rajshahi",
    latitude: 24.37,
    longitude: 88.6,
    crop: "Boro rice & Mango",
    greeting: "Warm afternoon breeze",
  },
  fields: [
    {
      id: "f-1",
      name: "East Mango",
      crop: "Mango",
      areaAcres: 2,
      statusNote: "Needs watch",
      moisturePct: 29,
      moistureHistory: [34, 31, 29],
      nitrogen: 28,
      phosphorus: 16,
      potassium: 24,
      ph: 6.4,
      row: 0,
      col: 0,
    },
  ],
  soilReadings: [],
  weatherForecast: [
    {
      day: "Today",
      tempC: 32,
      humidityPct: 68,
      rainChancePct: 25,
      summary: "Warm",
      highC: 34,
      lowC: 24,
      windKmh: 10,
    },
  ],
  weatherStations: [],
  diseaseRisks: [],
  marketPrices: [],
  recentOutcomes: [],
};

const sampleControls: WhatIfControls = {
  rainProbability: 65,
  waterPrice: 18,
  laborHours: 5,
  greensPriceChange: 8,
};

describe("what-if AI scenario analyzer", () => {
  it("produces identical fingerprints for identical slider and farm inputs", () => {
    const fp1 = buildWhatIfFingerprint(sampleState, sampleControls, "en");
    const fp2 = buildWhatIfFingerprint(sampleState, sampleControls, "en");
    const fpChangedSlider = buildWhatIfFingerprint(
      sampleState,
      { ...sampleControls, rainProbability: 20 },
      "en",
    );
    const fpBn = buildWhatIfFingerprint(sampleState, sampleControls, "bn");

    expect(fp1).toBe(fp2);
    expect(fp1).not.toBe(fpChangedSlider);
    expect(fp1).not.toBe(fpBn);
  });

  it("grounds fallback analysis in active farm name, location, and locale", () => {
    const math = evaluateWhatIf(sampleControls);
    const enResult = buildFallbackWhatIfAiAnalysis(
      sampleState,
      sampleControls,
      math,
      "en",
    );
    const bnResult = buildFallbackWhatIfAiAnalysis(
      sampleState,
      sampleControls,
      math,
      "bn",
    );

    expect(enResult.farmName).toBe("Padma Mango & Rice");
    expect(enResult.farmLocation).toBe("Rajshahi");
    expect(enResult.summary).toContain("Rajshahi");
    expect(enResult.opportunities.length).toBeGreaterThanOrEqual(2);
    expect(enResult.risks.length).toBeGreaterThanOrEqual(2);
    expect(enResult.recommendedActions.length).toBeGreaterThanOrEqual(2);

    expect(bnResult.locale).toBe("bn");
    expect(bnResult.summary).toContain("Rajshahi");
    expect(bnResult.recommendedActions[0].detail).toBeTruthy();
  });
});
