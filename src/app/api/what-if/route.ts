import { defaultWhatIf, evaluateWhatIf } from "@/mocks";
import type { WhatIfControls } from "@/mocks/types";
import { privateJson } from "@/lib/apiResponse";
import { requireUser } from "@/lib/authGuard";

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

export async function GET() {
  const user = await requireUser();
  if (user instanceof Response) return user;

  // TODO: Replace mock data with real database or external API logic.
  return privateJson({ controls: defaultWhatIf, result: evaluateWhatIf(defaultWhatIf) });
}

export async function POST(request: Request) {
  const user = await requireUser();
  if (user instanceof Response) return user;

  let controls: unknown;
  try {
    const body: unknown = await request.json();
    controls =
      typeof body === "object" && body !== null && "controls" in body ? body.controls : null;
  } catch {
    return privateJson({ error: "Invalid what-if controls" }, 400);
  }
  if (!isWhatIfControls(controls)) {
    return privateJson({ error: "Invalid what-if controls" }, 400);
  }

  // TODO: Replace mock data with real database or external API logic.
  return privateJson({ controls, result: evaluateWhatIf(controls) });
}
