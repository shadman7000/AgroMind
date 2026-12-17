import { GoogleGenAI } from "@google/genai";

const DEFAULT_MODEL_CHAIN = [
  "gemini-2.5-flash",
  "gemini-2.5-flash-lite",
  "gemini-2.0-flash",
  "gemini-2.0-flash-lite",
];
const PER_MODEL_TIMEOUT_MS = 15_000;

let lastSucceededModel: string | null = null;

export function getGeminiModelChain(): string[] {
  const configured = process.env.GEMINI_MODEL?.trim();
  const customFallbacks = (process.env.GEMINI_FALLBACK_MODELS ?? "")
    .split(",")
    .map((m) => m.trim())
    .filter(Boolean);

  const combined = [
    ...(configured ? [configured] : []),
    ...customFallbacks,
    ...DEFAULT_MODEL_CHAIN,
  ];

  const seen = new Set<string>();
  const chain: string[] = [];
  for (const model of combined) {
    if (!seen.has(model)) {
      seen.add(model);
      chain.push(model);
    }
  }
  return chain;
}

export function getGeminiModelName() {
  return lastSucceededModel ?? getGeminiModelChain()[0];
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

function isNonRetryableAuthError(message: string): boolean {
  return /API_KEY_INVALID|API key not valid|PERMISSION_DENIED|\b401\b|\b403\b/i.test(
    message,
  );
}

async function generateWithFallback<T>(
  kind: "JSON" | "text",
  prompt: string,
  config: { responseMimeType?: string; temperature: number },
  parse: (rawText: string) => T | null,
): Promise<T | null> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;

  const ai = new GoogleGenAI({ apiKey });
  const models = getGeminiModelChain();

  for (const model of models) {
    let timeoutId: ReturnType<typeof setTimeout> | undefined;
    try {
      const response = await Promise.race([
        ai.models.generateContent({
          model,
          contents: prompt,
          config,
        }),
        new Promise<never>((_, reject) => {
          timeoutId = setTimeout(
            () => reject(new Error("Gemini request timed out")),
            PER_MODEL_TIMEOUT_MS,
          );
        }),
      ]);

      const rawText = response.text?.trim();
      if (!rawText) {
        console.warn(`[geminiClient] ${kind} call returned empty response (${model})`);
        continue;
      }

      const parsed = parse(rawText);
      if (parsed !== null) {
        lastSucceededModel = model;
        return parsed;
      }
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      console.warn(`[geminiClient] ${kind} call failed (${model}): ${msg}`);
      if (isNonRetryableAuthError(msg)) {
        break;
      }
    } finally {
      if (timeoutId) clearTimeout(timeoutId);
    }
  }

  return null;
}

export async function callGeminiJson<T>(
  prompt: string,
  options?: { temperature?: number },
): Promise<T | null> {
  return generateWithFallback<T>(
    "JSON",
    prompt,
    {
      responseMimeType: "application/json",
      temperature: options?.temperature ?? 0.3,
    },
    (rawText) => JSON.parse(stripJsonFences(rawText)) as T,
  );
}

export async function callGeminiText(prompt: string): Promise<string | null> {
  return generateWithFallback<string>(
    "text",
    prompt,
    { temperature: 0.4 },
    (rawText) => rawText || null,
  );
}
