import { evaluateWhatIf } from "@/mocks";
import type { WhatIfControls } from "@/mocks/types";
import { buildFieldState } from "@/lib/agents/fieldState";
import type { AgentLocale } from "@/lib/agents/types";
import { getOrComputeWhatIfAiAnalysis } from "@/lib/agents/whatIfAi";
import { logApiFailure, privateJson } from "@/lib/apiResponse";
import { requireUser } from "@/lib/authGuard";
import { getDatabase } from "@/lib/database";

function isWhatIfControls(value: unknown): value is WhatIfControls {
  if (typeof value !== "object" || value === null) return false;
  const controls = value as Record<string, unknown>;

  return (
    typeof controls.rainProbability === "number" &&
    Number.isFinite(controls.rainProbability) &&
    controls.rainProbability >= 0 &&
    controls.rainProbability <= 100 &&
    typeof controls.waterPrice === "number" &&
    Number.isFinite(controls.waterPrice) &&
    controls.waterPrice >= 8 &&
    controls.waterPrice <= 40 &&
    typeof controls.laborHours === "number" &&
    Number.isFinite(controls.laborHours) &&
    controls.laborHours >= 1 &&
    controls.laborHours <= 10 &&
    typeof controls.greensPriceChange === "number" &&
    Number.isFinite(controls.greensPriceChange) &&
    controls.greensPriceChange >= -15 &&
    controls.greensPriceChange <= 15
  );
}

export async function POST(request: Request) {
  const user = await requireUser();
  if (user instanceof Response) return user;

  let controls: unknown;
  let locale: AgentLocale = "en";

  try {
    const body: unknown = await request.json();
    controls =
      typeof body === "object" && body !== null && "controls" in body
        ? body.controls
        : null;
    if (
      typeof body === "object" &&
      body !== null &&
      "locale" in body &&
      body.locale === "bn"
    ) {
      locale = "bn";
    }
  } catch {
    return privateJson({ error: "Invalid what-if controls" }, 400);
  }

  if (!isWhatIfControls(controls)) {
    return privateJson({ error: "Invalid what-if controls" }, 400);
  }

  try {
    const mathResult = evaluateWhatIf(controls);
    const sql = await getDatabase();
    const state = await buildFieldState(sql, user.userId);
    const analysis = await getOrComputeWhatIfAiAnalysis(
      sql,
      user.userId,
      state,
      controls,
      mathResult,
      locale,
    );

    return privateJson({ analysis });
  } catch (error) {
    logApiFailure("POST /api/what-if/analyze", error);
    return privateJson({ error: "Unable to analyze what-if scenario" }, 500);
  }
}
