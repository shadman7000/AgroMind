import { defaultWhatIf, evaluateWhatIf } from "@/mocks";
import type { WhatIfControls } from "@/mocks/types";
import { logApiFailure, privateJson } from "@/lib/apiResponse";
import { requireUser } from "@/lib/authGuard";
import { getDatabase } from "@/lib/database";

const LATEST_SCENARIO_ID = "latest";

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

  try {
    const sql = await getDatabase();
    const rows = await sql`
      SELECT controls, result FROM what_if_scenarios
      WHERE user_id = ${user.userId} AND id = ${LATEST_SCENARIO_ID}
      LIMIT 1
    `;
    if (rows.length > 0 && isWhatIfControls(rows[0].controls)) {
      return privateJson({
        controls: rows[0].controls,
        result: evaluateWhatIf(rows[0].controls),
      });
    }
  } catch (error) {
    logApiFailure("GET /api/what-if", error);
  }

  return privateJson({
    controls: defaultWhatIf,
    result: evaluateWhatIf(defaultWhatIf),
  });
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

  const result = evaluateWhatIf(controls);
  try {
    const sql = await getDatabase();
    await sql`
      INSERT INTO what_if_scenarios (id, user_id, controls, result)
      VALUES (
        ${LATEST_SCENARIO_ID},
        ${user.userId},
        ${JSON.stringify(controls)}::jsonb,
        ${JSON.stringify(result)}::jsonb
      )
      ON CONFLICT (user_id, id)
      DO UPDATE SET
        controls = EXCLUDED.controls,
        result = EXCLUDED.result,
        updated_at = NOW()
    `;
  } catch (error) {
    logApiFailure("POST /api/what-if", error);
  }

  return privateJson({ controls, result });
}
