import { GoogleGenAI } from "@google/genai";

const DEFAULT_MODEL = "gemini-2.5-flash";
const TIMEOUT_MS = 25_000;

export function getGeminiModelName() {
  const configured = process.env.GEMINI_MODEL?.trim();
  return configured || DEFAULT_MODEL;
}

export function isGeminiConfigured() {
  return Boolean(process.env.GEMINI_API_KEY?.trim());
}

function stripJsonFences(raw: string) {
  const trimmed = raw.trim();
  if (!trimmed.startsWith("```")) return trimmed;
  return trimmed
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "")
    .trim();
}

export async function callGeminiJson<T>(
  prompt: string,
  options?: { temperature?: number },
): Promise<T | null> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;

  const model = getGeminiModelName();
  const ai = new GoogleGenAI({ apiKey });

  let timeoutId: ReturnType<typeof setTimeout> | undefined;
  try {
    const response = await Promise.race([
      ai.models.generateContent({
        model,
        contents: prompt,
        config: {
          responseMimeType: "application/json",
          temperature: options?.temperature ?? 0.3,
        },
      }),
      new Promise<never>((_, reject) => {
        timeoutId = setTimeout(
          () => reject(new Error("Gemini request timed out")),
          TIMEOUT_MS,
        );
      }),
    ]);

    const text = response.text;
    if (!text) return null;
    return JSON.parse(stripJsonFences(text)) as T;
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    console.warn(`[geminiClient] JSON call failed (${model}): ${msg}`);
    return null;
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
  }
}

export async function callGeminiText(prompt: string): Promise<string | null> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;

  const model = getGeminiModelName();
  const ai = new GoogleGenAI({ apiKey });

  let timeoutId: ReturnType<typeof setTimeout> | undefined;
  try {
    const response = await Promise.race([
      ai.models.generateContent({
        model,
        contents: prompt,
        config: {
          temperature: 0.4,
        },
      }),
      new Promise<never>((_, reject) => {
        timeoutId = setTimeout(
          () => reject(new Error("Gemini request timed out")),
          TIMEOUT_MS,
        );
      }),
    ]);

    const text = response.text?.trim();
    return text || null;
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    console.warn(`[geminiClient] text call failed (${model}): ${msg}`);
    return null;
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
  }
}
