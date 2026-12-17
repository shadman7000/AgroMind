import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextResponse } from "next/server";

const mockRequireUser = vi.fn();

vi.mock("@/lib/authGuard", () => ({
  requireUser: () => mockRequireUser(),
}));

import { POST } from "@/app/api/costing/estimate/route";

describe("POST /api/costing/estimate", () => {
  beforeEach(() => {
    mockRequireUser.mockReset();
    mockRequireUser.mockResolvedValue({ userId: "user-123" });
  });

  it("returns 401 when unauthenticated", async () => {
    mockRequireUser.mockResolvedValueOnce(
      NextResponse.json({ error: "Unauthorized" }, { status: 401 }),
    );

    const req = new Request("http://localhost/api/costing/estimate", {
      method: "POST",
      body: JSON.stringify({}),
    });
    const res = await POST(req);
    expect(res.status).toBe(401);
  });

  it("calculates deterministic yield, revenue, costs, and profit including otherCostBdt", async () => {
    const req = new Request("http://localhost/api/costing/estimate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        acres: 1.5,
        expectedYieldKgPerAcre: 120,
        expectedPricePerKg: 42,
        waterCostBdt: 90,
        fertilizerCostBdt: 112,
        laborCostBdt: 250,
        otherCostBdt: 48,
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json).toEqual({
      acres: 1.5,
      totalYieldKg: 180,
      revenueBdt: 7560,
      totalCostBdt: 500,
      estimatedProfitBdt: 7060,
      breakdown: {
        waterCostBdt: 90,
        fertilizerCostBdt: 112,
        laborCostBdt: 250,
        otherCostBdt: 48,
      },
    });
  });

  it("returns 400 for zero acres, negative costs, or invalid JSON", async () => {
    const zeroAcres = await POST(
      new Request("http://localhost/api/costing/estimate", {
        method: "POST",
        body: JSON.stringify({
          acres: 0,
          expectedYieldKgPerAcre: 120,
          expectedPricePerKg: 42,
          waterCostBdt: 90,
          fertilizerCostBdt: 112,
          laborCostBdt: 250,
        }),
      }),
    );
    expect(zeroAcres.status).toBe(400);

    const negativeOther = await POST(
      new Request("http://localhost/api/costing/estimate", {
        method: "POST",
        body: JSON.stringify({
          acres: 1,
          expectedYieldKgPerAcre: 120,
          expectedPricePerKg: 42,
          waterCostBdt: 90,
          fertilizerCostBdt: 112,
          laborCostBdt: 250,
          otherCostBdt: -5,
        }),
      }),
    );
    expect(negativeOther.status).toBe(400);

    const badJson = await POST(
      new Request("http://localhost/api/costing/estimate", {
        method: "POST",
        body: "{bad",
      }),
    );
    expect(badJson.status).toBe(400);
  });
});
