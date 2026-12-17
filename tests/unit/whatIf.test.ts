import { beforeEach, describe, expect, it, vi } from "vitest";
import { defaultWhatIf, evaluateWhatIf } from "@/mocks";

const mockRequireUser = vi.fn();
const mockSql = vi.fn();

vi.mock("@/lib/authGuard", () => ({
  requireUser: () => mockRequireUser(),
}));

vi.mock("@/lib/database", () => ({
  getDatabase: async () => mockSql,
}));

import { POST } from "@/app/api/what-if/route";

describe("what-if evaluation and API", () => {
  beforeEach(() => {
    mockRequireUser.mockReset();
    mockRequireUser.mockResolvedValue({ userId: "user-123" });
    mockSql.mockReset();
    mockSql.mockResolvedValue([]);
  });

  it("switches to rainy path when rainProbability >= 55", () => {
    const dry = evaluateWhatIf({ ...defaultWhatIf, rainProbability: 25 });
    const rainy = evaluateWhatIf({ ...defaultWhatIf, rainProbability: 75 });

    expect(dry.rainy).toBe(false);
    expect(dry.wateringLiters).toBeGreaterThan(0);
    expect(rainy.rainy).toBe(true);
    expect(rainy.wateringLiters).toBe(0);
    expect(rainy.fertilizerKg).toBe(0);
  });

  it("subtracts laborCost from expectedProfitBdt", () => {
    const lowLabor = evaluateWhatIf({ ...defaultWhatIf, laborHours: 2 });
    const highLabor = evaluateWhatIf({ ...defaultWhatIf, laborHours: 6 });

    expect(highLabor.laborCost - lowLabor.laborCost).toBe(320);
    expect(lowLabor.expectedProfitBdt - highLabor.expectedProfitBdt).toBe(320);
  });

  it("validates controls on POST /api/what-if", async () => {
    const invalidRes = await POST(
      new Request("http://localhost/api/what-if", {
        method: "POST",
        body: JSON.stringify({
          controls: { ...defaultWhatIf, rainProbability: 120 },
        }),
      }),
    );
    expect(invalidRes.status).toBe(400);

    const validRes = await POST(
      new Request("http://localhost/api/what-if", {
        method: "POST",
        body: JSON.stringify({
          controls: { ...defaultWhatIf, rainProbability: 70 },
        }),
      }),
    );
    expect(validRes.status).toBe(200);
    const json = await validRes.json();
    expect(json.result.rainy).toBe(true);
  });
});
