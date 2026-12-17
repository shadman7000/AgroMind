import {
  callGeminiJson,
  callGeminiText,
  getGeminiModelName,
  isGeminiConfigured,
} from "./geminiClient";
import type { AgentLocale, ChatMessage, FieldState } from "./types";

function buildFallbackChatReply(
  state: FieldState,
  locale: AgentLocale,
): string {
  const driest = [...state.fields].sort(
    (a, b) => a.moisturePct - b.moisturePct,
  )[0];
  const tomorrow = state.weatherForecast[1] ?? state.weatherForecast[0];
  const topDisease = [...state.diseaseRisks].sort(
    (a, b) => b.probabilityPct - a.probabilityPct,
  )[0];

  if (locale === "bn") {
    const plotPart = driest
      ? `আপনার সবচেয়ে শুকনো জমি ${driest.name} (${driest.crop}), যেখানে আর্দ্রতা ${driest.moisturePct}% এবং নাইট্রোজেন ${driest.nitrogen} ppm। `
      : "";
    const rainPart = tomorrow
      ? `আগামীকাল বৃষ্টির সম্ভাবনা ${tomorrow.rainChancePct}% — ${(tomorrow.rainChancePct ?? 0) >= 55 ? "ভারী সেচ ও ইউরিয়া আপাতত স্থগিত রেখে নালা পরিষ্কার রাখুন।" : "সকালের দিকে হালকা সেচ দেওয়া নিরাপদ।"} `
      : "";
    const riskPart = topDisease
      ? `সবচেয়ে বড় রোগের ঝুঁকি: ${topDisease.name} (${topDisease.probabilityPct}%)।`
      : "";
    return `${plotPart}${rainPart}${riskPart}`.trim();
  }

  const plotPart = driest
    ? `Your driest plot right now is ${driest.name} (${driest.crop}) at ${driest.moisturePct}% moisture and ${driest.nitrogen} ppm nitrogen. `
    : "";
  const rainPart = tomorrow
    ? `Tomorrow's rain probability is ${tomorrow.rainChancePct}% — ${tomorrow.rainChancePct >= 55 ? "hold heavy watering and urea, and clear field drainage." : "morning irrigation is safe before heat rises."} `
    : "";
  const riskPart = topDisease
    ? `Top watch item: ${topDisease.name} (${topDisease.probabilityPct}%).`
    : "";
  return `${plotPart}${rainPart}${riskPart}`.trim();
}

function sanitizePlainText(text: string): string {
  return text.replace(/<\/?[a-z][^>]*>/gi, "").trim();
}

export async function generateChatReply(
  state: FieldState,
  history: ChatMessage[],
  userMessage: string,
  locale: AgentLocale,
): Promise<{ content: string; source: "gemini" | "fallback"; model: string | null }> {
  if (!isGeminiConfigured()) {
    return {
      content: buildFallbackChatReply(state, locale),
      source: "fallback",
      model: null,
    };
  }

  const languageRule =
    locale === "bn"
      ? "Reply in natural, farmer-friendly Bangla (বাংলা). Keep any metric units/BDT clear."
      : "Reply in clear, practical English.";

  const contextJson = JSON.stringify({
    farm: state.farm,
    fields: state.fields.map((f) => ({
      name: f.name,
      crop: f.crop,
      areaAcres: f.areaAcres,
      moisturePct: f.moisturePct,
      nitrogen: f.nitrogen,
      phosphorus: f.phosphorus,
      potassium: f.potassium,
      ph: f.ph,
      statusNote: f.statusNote,
    })),
    weatherForecast: state.weatherForecast.slice(0, 3),
    diseaseRisks: state.diseaseRisks,
    marketPrices: state.marketPrices.map((m) => ({
      crop: m.crop,
      unit: m.unit,
      priceBdt: m.priceBdt,
      changePct: m.changePct,
    })),
    recentOutcomes: state.recentOutcomes.slice(0, 3),
  });

  const historyLines = history
    .slice(-8)
    .map((msg) => `${msg.role === "user" ? "Farmer" : "Copilot"}: ${msg.content}`)
    .join("\n");

  const prompt = `You are AgroMind Copilot, a practical agronomy & farm-decision assistant for smallholder farmers in Bangladesh.
${languageRule}
Use plain text only — never include HTML tags (like <b>) or Markdown syntax.
Be concise (2-5 sentences or short bullets). Ground every answer in the farmer's live field, soil, weather, and market data below. Do not invent sensor numbers that are not in the data.

Live Farm State JSON:
${contextJson}

Recent conversation:
${historyLines || "(no prior messages)"}

Farmer's question:
${userMessage}`;

  const reply = await callGeminiText(prompt);
  if (!reply) {
    return {
      content: buildFallbackChatReply(state, locale),
      source: "fallback",
      model: null,
    };
  }

  const clean = sanitizePlainText(reply);
  if (!clean) {
    return {
      content: buildFallbackChatReply(state, locale),
      source: "fallback",
      model: null,
    };
  }

  return {
    content: clean.slice(0, 2000),
    source: "gemini",
    model: getGeminiModelName(),
  };
}

export async function translateChatMessages(
  messages: { id: string; content: string }[],
  targetLocale: AgentLocale,
): Promise<Record<string, string> | null> {
  if (!isGeminiConfigured() || messages.length === 0) return null;

  const targetLang =
    targetLocale === "bn"
      ? "natural, farmer-friendly Bangla (বাংলা)"
      : "clear, practical English";

  const prompt = `Translate each item's "content" field into ${targetLang}.
Keep every "id" exact and unchanged.
Use plain text only — never include HTML tags (like <b>) or Markdown syntax.

Input JSON:
${JSON.stringify(messages.slice(0, 30))}

Respond with ONE JSON object matching:
{
  "items": [
    { "id": "original-id", "content": "translated text" }
  ]
}`;

  const raw = await callGeminiJson<{ items?: unknown }>(prompt);
  if (!raw || !Array.isArray(raw.items)) return null;

  const map: Record<string, string> = {};
  for (const item of raw.items) {
    if (
      typeof item === "object" &&
      item !== null &&
      "id" in item &&
      "content" in item &&
      typeof item.id === "string" &&
      typeof item.content === "string"
    ) {
      const clean = sanitizePlainText(item.content);
      if (clean) {
        map[item.id] = clean.slice(0, 2000);
      }
    }
  }

  return Object.keys(map).length > 0 ? map : null;
}
