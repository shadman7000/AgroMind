import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  buildOsmEmbedUrl,
  DEFAULT_LOCATION,
  isValidCoordinates,
  resolveFarmCoordinates,
} from "@/lib/locations";

const mockRequireUser = vi.fn();
const mockSql = vi.fn();

vi.mock("@/lib/authGuard", () => ({
  requireUser: () => mockRequireUser(),
}));

vi.mock("@/lib/database", () => ({
  getDatabase: async () => mockSql,
}));

vi.mock("@/lib/farms", () => ({
  ensureUserFarm: vi.fn().mockResolvedValue(undefined),
}));

import { PATCH } from "@/app/api/farms/[id]/route";

describe("locations helpers and farm location API", () => {
  beforeEach(() => {
    mockRequireUser.mockReset();
    mockRequireUser.mockResolvedValue({ userId: "user-123" });
    mockSql.mockReset();
  });

  it("validates coordinates and builds OSM embed URLs", () => {
    expect(isValidCoordinates(23.8583, 90.2667)).toBe(true);
    expect(isValidCoordinates(95, 90)).toBe(false);
    expect(isValidCoordinates(23, Number.NaN)).toBe(false);

    const url = buildOsmEmbedUrl(24.8949, 91.8687);
    expect(url).toContain("openstreetmap.org/export/embed.html");
    expect(url).toContain("marker=24.89490%2C91.86870");
  });

  it("resolves coordinates from explicit fields, presets, or default", () => {
    expect(
      resolveFarmCoordinates({
        location: "Custom Spot",
        latitude: 24.12346,
        longitude: 89.54321,
      }),
    ).toEqual({
      name: "Custom Spot",
      latitude: 24.1235,
      longitude: 89.5432,
      cacheKey: "24.12,89.54",
    });

    expect(resolveFarmCoordinates({ location: "Sylhet" })).toEqual({
      name: "Sylhet",
      latitude: 24.8949,
      longitude: 91.8687,
      cacheKey: "24.89,91.87",
    });

    expect(resolveFarmCoordinates(null)).toEqual({
      name: DEFAULT_LOCATION.name,
      latitude: DEFAULT_LOCATION.latitude,
      longitude: DEFAULT_LOCATION.longitude,
      cacheKey: "23.86,90.27",
    });
  });

  it("validates and updates farm location via PATCH /api/farms/[id]", async () => {
    const badRes = await PATCH(
      new Request("http://localhost/api/farms/farm-demo-1", {
        method: "PATCH",
        body: JSON.stringify({ location: "Sylhet", latitude: 200, longitude: 91 }),
      }),
      { params: Promise.resolve({ id: "farm-demo-1" }) },
    );
    expect(badRes.status).toBe(400);

    mockSql
      .mockResolvedValueOnce([
        {
          data: {
            id: "farm-demo-1",
            name: "Shondha Fields",
            location: "Savar, Dhaka",
            crop: "Boro rice + leafy greens",
            greeting: "Good morning",
          },
        },
      ])
      .mockResolvedValueOnce([]);

    const okRes = await PATCH(
      new Request("http://localhost/api/farms/farm-demo-1", {
        method: "PATCH",
        body: JSON.stringify({
          location: "Sylhet",
          latitude: 24.8949,
          longitude: 91.8687,
        }),
      }),
      { params: Promise.resolve({ id: "farm-demo-1" }) },
    );
    expect(okRes.status).toBe(200);
    const json = await okRes.json();
    expect(json.location).toBe("Sylhet");
    expect(json.latitude).toBe(24.8949);
    expect(json.longitude).toBe(91.8687);
  });
});
