import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  diseaseRisks,
  farm,
  fields,
  marketPrices,
  soilHistory,
  weatherForecast,
  weatherStations,
} from "@/mocks";
import type { FieldState } from "@/lib/agents/types";

const mockIsGeminiConfigured = vi.fn();
const mockCallGeminiJson = vi.fn();

vi.mock("@/lib/agents/geminiClient", () => ({
  isGeminiConfigured: () => mockIsGeminiConfigured(),
  callGeminiJson: (prompt: string) => mockCallGeminiJson(prompt),
  getGeminiModelName: () => "gemini-2.5-flash",
}));

import {
  buildDeterministicPlan,
  generateDailyPlan,
  translatePlanPayload,
} from "@/lib/agents/orchestrator";

const baseState: FieldState = {
  farm,
  fields,
  soilReadings: soilHistory,
  weatherForecast,
  weatherStations,
  diseaseRisks,
  marketPrices,
  recentOutcomes: [],
};

describe("multi-agent orchestrator", () => {
  beforeEach(() => {
    mockIsGeminiConfigured.mockReset();
    mockCallGeminiJson.mockReset();
  });

  it("builds localized deterministic fallback plans in en and bn", () => {
    const enPlan = buildDeterministicPlan(baseState, undefined, "en");
    expect(enPlan.source).toBe("fallback");
    expect(enPlan.locale).toBe("en");
    expect(enPlan.specialists).toHaveLength(4);
    expect(enPlan.actions.length).toBeGreaterThanOrEqual(3);
    expect(enPlan.actions.every((a) => a.status === "pending")).toBe(true);

    const bnPlan = buildDeterministicPlan(baseState, undefined, "bn");
    expect(bnPlan.source).toBe("fallback");
    expect(bnPlan.locale).toBe("bn");
    expect(bnPlan.summary).toMatch(/[\u0980-\u09FF]/);
    expect(bnPlan.actions[0].title).toMatch(/[\u0980-\u09FF]/);
  });

  it("uses deterministic fallback when Gemini is not configured or fails", async () => {
    mockIsGeminiConfigured.mockReturnValue(false);
    const noKeyResult = await generateDailyPlan(baseState, "en");
    expect(noKeyResult.source).toBe("fallback");

    mockIsGeminiConfigured.mockReturnValue(true);
    mockCallGeminiJson.mockResolvedValue(null);
    const failedResult = await generateDailyPlan(baseState, "bn");
    expect(failedResult.source).toBe("fallback");
    expect(failedResult.locale).toBe("bn");
  });

  it("synthesizes specialist reports and coordinator output when Gemini succeeds", async () => {
    mockIsGeminiConfigured.mockReturnValue(true);

    mockCallGeminiJson
      .mockResolvedValueOnce({
        headline: "Plot B needs light water",
        recommendation: "Water Plot B lightly before 9am.",
        rationale: "Moisture is 28%.",
        priority: "high",
      })
      .mockResolvedValueOnce({
        headline: "Watch Plot A blight",
        recommendation: "Scout edges early.",
        rationale: "Risk is 34%.",
        priority: "medium",
      })
      .mockResolvedValueOnce({
        headline: "Delay urea before rain",
        recommendation: "Hold urea until showers pass.",
        rationale: "72% rain tomorrow.",
        priority: "medium",
      })
      .mockResolvedValueOnce({
        headline: "Greens prices steady",
        recommendation: "Prioritize leafy greens quality.",
        rationale: "Market at 42 BDT/kg.",
        priority: "medium",
      })
      .mockResolvedValueOnce({
        summary: "Lightly water Plot B today and hold urea before tomorrow's rain.",
        conflicts: [
          {
            topic: "Plot B irrigation vs rain",
            positions: "Soil wants water; irrigation warns of rain.",
            resolution: "Light soak only and delay urea.",
          },
        ],
        actions: [
          {
            id: "ai-1",
            title: "Light soak on Plot B",
            detail: "Apply 90L before 9am.",
            why: "Balances 28% moisture against 72% rain tomorrow.",
            costBdt: 45,
            expectedBenefit: "Avoid wilting without wasting pump budget",
            category: "water",
            status: "accepted",
          },
        ],
      });

    const result = await generateDailyPlan(baseState, "en");
    expect(result.source).toBe("gemini");
    expect(result.model).toBe("gemini-2.5-flash");
    expect(result.specialists).toHaveLength(4);
    expect(result.conflicts).toHaveLength(1);
    expect(result.actions).toHaveLength(1);
    // Coordinator must normalize newly generated actions to pending.
    expect(result.actions[0].status).toBe("pending");
  });

  it("translates plan actions while preserving ids, status, and costBdt", async () => {
    mockIsGeminiConfigured.mockReturnValue(true);
    mockCallGeminiJson.mockResolvedValueOnce({
      summary: "বি জমিতে হালকা সেচ দিন।",
      specialists: [],
      conflicts: [],
      actions: [
        {
          id: "ai-1",
          title: "বি জমিতে হালকা সেচ",
          detail: "সকাল ৯টার আগে ৯০ লিটার পানি দিন।",
          why: "মাটির আর্দ্রতা কম।",
          expectedBenefit: "গাছ সতেজ থাকবে",
          costBdt: 9999,
          status: "rejected",
        },
      ],
    });

    const origPlan = buildDeterministicPlan(baseState, undefined, "en");
    const singleAction = [{ ...origPlan.actions[0], id: "ai-1", costBdt: 45, status: "accepted" as const }];

    const translated = await translatePlanPayload({
      summary: "Water Plot B lightly.",
      specialists: origPlan.specialists,
      conflicts: origPlan.conflicts,
      actions: singleAction,
      targetLocale: "bn",
    });

    expect(translated).not.toBeNull();
    expect(translated?.actions[0].id).toBe("ai-1");
    expect(translated?.actions[0].costBdt).toBe(45);
    expect(translated?.actions[0].status).toBe("accepted");
    expect(translated?.actions[0].title).toBe("বি জমিতে হালকা সেচ");
  });
});
