
import { logApiFailure, privateJson } from "@/lib/apiResponse";
import { requireUser } from "@/lib/authGuard";

type CostingInput = {
  acres: number;
  expectedYieldKgPerAcre: number;
  expectedPricePerKg: number;
  waterCostBdt: number;
  fertilizerCostBdt: number;
  laborCostBdt: number;
  otherCostBdt?: number;
};

function isValidInput(value: unknown): value is CostingInput {
  if (typeof value !== "object" || value === null) return false;

  const input = value as Record<string, unknown>;

  const requiredFields = [
    "acres",
    "expectedYieldKgPerAcre",
    "expectedPricePerKg",
    "waterCostBdt",
    "fertilizerCostBdt",
    "laborCostBdt",
  ];

  for (const field of requiredFields) {
    const number = input[field];

    if (
      typeof number !== "number" ||
      !Number.isFinite(number) ||
      number < 0
    ) {
      return false;
    }
  }

  if (input.acres === 0 || input.expectedYieldKgPerAcre === 0) {
    return false;
  }

  if (
    input.otherCostBdt !== undefined &&
    (typeof input.otherCostBdt !== "number" ||
      !Number.isFinite(input.otherCostBdt) ||
      input.otherCostBdt < 0)
  ) {
    return false;
  }

  return true;
}

export async function POST(request: Request) {
  const user = await requireUser();
  if (user instanceof Response) return user;

  let body: unknown;

  try {
    body = await request.json();
  } catch {
    return privateJson({ error: "Invalid JSON body" }, 400);
  }

  if (!isValidInput(body)) {
    return privateJson({ error: "Invalid costing inputs" }, 400);
  }

  try {
    const totalYieldKg = body.acres * body.expectedYieldKgPerAcre;
    const revenueBdt = totalYieldKg * body.expectedPricePerKg;

    const totalCostBdt =
      body.waterCostBdt +
      body.fertilizerCostBdt +
      body.laborCostBdt +
      (body.otherCostBdt ?? 0);

    const estimatedProfitBdt = revenueBdt - totalCostBdt;

    return privateJson({
      acres: body.acres,
      totalYieldKg,
      revenueBdt,
      totalCostBdt,
      estimatedProfitBdt,
      breakdown: {
        waterCostBdt: body.waterCostBdt,
        fertilizerCostBdt: body.fertilizerCostBdt,
        laborCostBdt: body.laborCostBdt,
        otherCostBdt: body.otherCostBdt ?? 0,
      },
    });
  } catch (error) {
    logApiFailure("POST /api/costing/estimate", error);
    return privateJson({ error: "Unable to calculate estimate" }, 500);
  }
}
