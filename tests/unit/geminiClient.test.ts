import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const generateContentMock = vi.fn();

vi.mock("@google/genai", () => ({
  GoogleGenAI: class MockGoogleGenAI {
    models = {
      generateContent: generateContentMock,
    };
  },
}));

import {
  callGeminiJson,
  callGeminiText,
  getGeminiModelChain,
  getGeminiModelName,
  resetGeminiModelHealth,
} from "@/lib/agents/geminiClient";

describe("geminiClient multi-model fallback", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    vi.clearAllMocks();
    resetGeminiModelHealth();
    process.env = { ...originalEnv, GEMINI_API_KEY: "test-key" };
    delete process.env.GEMINI_MODEL;
    delete process.env.GEMINI_FALLBACK_MODELS;
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it("builds default and custom model chains without duplicates", () => {
    expect(getGeminiModelChain()).toEqual([
      "gemini-3.8-flash",
      "gemini-3.5-flash-lite",
      "gemini-2.5-flash",
      "gemini-3.1-flash-lite",
    ]);

    process.env.GEMINI_MODEL = "gemini-2.5-pro";
    process.env.GEMINI_FALLBACK_MODELS =
      "gemini-3.8-flash, gemini-2.5-pro, gemini-3.1-flash-lite";

    expect(getGeminiModelChain()).toEqual([
      "gemini-2.5-pro",
      "gemini-3.8-flash",
      "gemini-3.1-flash-lite",
      "gemini-3.5-flash-lite",
      "gemini-2.5-flash",
    ]);
  });

  it("falls back to the next model when primary returns 503 or rate limit", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

    generateContentMock
      .mockRejectedValueOnce(new Error("503 Service Unavailable: high demand"))
      .mockResolvedValueOnce({ text: '{"ok":true}' });

    const res = await callGeminiJson<{ ok: boolean }>("test prompt");
    expect(res).toEqual({ ok: true });
    expect(generateContentMock).toHaveBeenCalledTimes(2);
    expect(generateContentMock.mock.calls[0][0].model).toBe("gemini-3.8-flash");
    expect(generateContentMock.mock.calls[1][0].model).toBe("gemini-3.5-flash-lite");
    expect(getGeminiModelName()).toBe("gemini-3.5-flash-lite");

    warnSpy.mockRestore();
  });

  it("skips retired 404 models on subsequent requests", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

    generateContentMock
      .mockRejectedValueOnce(new Error("404 NOT_FOUND: model no longer available"))
      .mockResolvedValueOnce({ text: "first reply" })
      .mockResolvedValueOnce({ text: "second reply" });

    const first = await callGeminiText("hello");
    const second = await callGeminiText("hello again");

    expect(first).toBe("first reply");
    expect(second).toBe("second reply");
    expect(generateContentMock).toHaveBeenCalledTimes(3);
    expect(generateContentMock.mock.calls[0][0].model).toBe("gemini-3.8-flash");
    expect(generateContentMock.mock.calls[1][0].model).toBe("gemini-3.5-flash-lite");
    expect(generateContentMock.mock.calls[2][0].model).toBe("gemini-3.5-flash-lite");

    warnSpy.mockRestore();
  });

  it("returns null after trying the whole chain when every model fails", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

    generateContentMock.mockRejectedValue(new Error("429 quota exceeded"));

    const res = await callGeminiText("hello");
    expect(res).toBeNull();
    expect(generateContentMock).toHaveBeenCalledTimes(4);

    warnSpy.mockRestore();
  });

  it("stops early without retrying remaining models on invalid API key errors", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

    generateContentMock.mockRejectedValueOnce(
      new Error("403 API_KEY_INVALID: API key not valid"),
    );

    const res = await callGeminiText("hello");
    expect(res).toBeNull();
    expect(generateContentMock).toHaveBeenCalledTimes(1);

    warnSpy.mockRestore();
  });
});
