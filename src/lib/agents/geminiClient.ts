import { GoogleGenAI } from "@google/genai";

const DEFAULT_MODEL_CHAIN = [
  "gemini-3.8-flash",
  "gemini-3.5-flash-lite",
  "gemini-2.5-flash",
  "gemini-3.1-flash-lite",
];
const PER_MODEL_TIMEOUT_MS = 15_000;
const MODEL_COOLDOWN_MS = 60_000;

let lastSucceededModel: string | null = null;
const retiredModels = new Set<string>();
const modelCooldownUntil = new Map<string, number>();

export function resetGeminiModelHealth() {
  lastSucceededModel = null;
  retiredModels.clear();
  modelCooldownUntil.clear();
}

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

function isNotFoundModelError(message: string): boolean {
  return /NOT_FOUND|no longer available|\b404\b/i.test(message);
}

function isTransientCapacityError(message: string): boolean {
  return /UNAVAILABLE|\b503\b|\b429\b|RESOURCE_EXHAUSTED|high demand|quota|timed out/i.test(
    message,
  );
}

function orderModelsForAttempt(models: string[]): string[] {
  const active = models.filter((m) => !retiredModels.has(m));
  const now = Date.now();
  const ready: string[] = [];
  const cooling: string[] = [];
  for (const model of active) {
    if ((modelCooldownUntil.get(model) ?? 0) <= now) {
      ready.push(model);
    } else {
      cooling.push(model);
    }
  }
  return [...ready, ...cooling];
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
  const models = orderModelsForAttempt(getGeminiModelChain());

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
        modelCooldownUntil.delete(model);
        return parsed;
      }
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      console.warn(`[geminiClient] ${kind} call failed (${model}): ${msg}`);
      if (isNonRetryableAuthError(msg)) {
        break;
      }
      if (isNotFoundModelError(msg)) {
        retiredModels.add(model);
      } else if (isTransientCapacityError(msg)) {
        modelCooldownUntil.set(model, Date.now() + MODEL_COOLDOWN_MS);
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
