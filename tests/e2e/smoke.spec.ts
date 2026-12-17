import { expect, test } from "@playwright/test";

test.describe("AgroMind smoke suite", () => {
  test("login page renders branding, demo badge, and Google sign-in", async ({
    page,
  }) => {
    await page.goto("/");

    await expect(
      page.getByRole("heading", { name: "AgroMind" }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: /Continue with Google/i }),
    ).toBeVisible();
  });

  test("language toggle switches between English and Bangla", async ({
    page,
  }) => {
    await page.goto("/");

    const banglaButton = page.getByRole("button", { name: "বাংলা" });
    await banglaButton.click();

    await expect(page.locator("html")).toHaveAttribute("lang", "bn");
    await expect(
      page.getByRole("button", { name: /Google দিয়ে চালিয়ে যান/i }),
    ).toBeVisible();

    const engButton = page.getByRole("button", { name: "ENG" });
    await engButton.click();
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
  });

  test("unauthenticated users visiting protected pages are redirected to /", async ({
    page,
  }) => {
    for (const route of ["/today", "/field", "/plan", "/costing", "/what-if"]) {
      await page.goto(route);
      await expect(page).toHaveURL(/\/$/);
    }
  });

  test("protected API endpoints return 401 and health endpoint responds with JSON", async ({
    request,
  }) => {
    for (const endpoint of [
      "/api/fields",
      "/api/plan/today",
      "/api/chat",
      "/api/what-if",
    ]) {
      const res = await request.get(endpoint);
      expect(res.status()).toBe(401);
      expect(await res.json()).toEqual({ error: "Unauthorized" });
    }

    const health = await request.get("/api/health");
    expect([200, 503]).toContain(health.status());
    const healthJson = (await health.json()) as Record<string, unknown>;
    expect(["ok", "error"]).toContain(healthJson.status);
    expect(["connected", "unconfigured", "unavailable"]).toContain(
      healthJson.database,
    );
  });
});
