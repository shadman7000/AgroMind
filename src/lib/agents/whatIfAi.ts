import crypto from "node:crypto";
import type { WhatIfResult } from "@/lib/api";
import type { getDatabase } from "@/lib/database";
import type { WhatIfControls } from "@/mocks/types";
import { sanitizePlainText } from "./disease";
import {
  callGeminiJson,
  getGeminiModelName,
  isGeminiConfigured,
} from "./geminiClient";
import type {
  AgentLocale,
  FieldState,
  WhatIfAiAction,
  WhatIfAiAnalysis,
} from "./types";

type Database = Awaited<ReturnType<typeof getDatabase>>;

const WHAT_IF_CACHE_TTL_MS = 24 * 60 * 60 * 1000;

export function buildWhatIfFingerprint(
  state: FieldState,
  controls: WhatIfControls,
  locale: AgentLocale,
): string {
  const todayWx = state.weatherForecast[0];
  const payload = {
    farmId: state.farm.id,
    location: state.farm.location.trim().toLowerCase(),
    fields: [...state.fields]
      .map((f) => ({
        crop: f.crop.trim().toLowerCase(),
        moistureBucket: Math.round(f.moisturePct / 5) * 5,
      }))
      .sort((a, b) =>
        `${a.crop}:${a.moistureBucket}`.localeCompare(`${b.crop}:${b.moistureBucket}`),
      ),
    todayWeather: todayWx
      ? {
          tempBucket: Math.round(todayWx.tempC / 2) * 2,
          humidityBucket: Math.round(todayWx.humidityPct / 5) * 5,
          rainBucket: Math.round(todayWx.rainChancePct / 10) * 10,
        }
      : null,
    controls: {
      rainProbability: controls.rainProbability,
      waterPrice: controls.waterPrice,
      laborHours: controls.laborHours,
      greensPriceChange: controls.greensPriceChange,
    },
    locale,
  };

  return crypto
    .createHash("sha256")
    .update(JSON.stringify(payload))
    .digest("hex")
    .slice(0, 24);
}

export function buildFallbackWhatIfAiAnalysis(
  state: FieldState,
  controls: WhatIfControls,
  mathResult: WhatIfResult,
  locale: AgentLocale,
): WhatIfAiAnalysis {
  const bn = locale === "bn";
  const crops = [...new Set(state.fields.map((f) => f.crop))].join(", ") || state.farm.crop;
  const driest = [...state.fields].sort((a, b) => a.moisturePct - b.moisturePct)[0];
  const rainy = mathResult.rainy;

  const headline = bn
    ? rainy
      ? `${state.farm.name}: বৃষ্টির সম্ভাবনা ${controls.rainProbability}% — সেচ কমিয়ে মুনাফা সুরক্ষিত রাখুন`
      : `${state.farm.name}: শুষ্ক পরিস্থিতি (${controls.rainProbability}% বৃষ্টি) — খরচ ও সেচে ভারসাম্য রাখুন`
    : rainy
      ? `${state.farm.name}: ${controls.rainProbability}% rain outlook cuts pumping cost`
      : `${state.farm.name}: Dry ${controls.rainProbability}% rain scenario requires targeted watering`;

  const summary = bn
    ? `${state.farm.location}-এর ${crops} জমির জন্য এই পরিস্থিতি অনুযায়ী আনুমানিক মুনাফা ৳${mathResult.expectedProfitBdt.toLocaleString()} এবং রোগের ঝুঁকি ${mathResult.diseaseRiskPct}%। পানি বাবদ ৳${mathResult.waterCost} ও শ্রম বাবদ ৳${mathResult.laborCost} ব্যয় ধরা হয়েছে।`
    : `For ${crops} at ${state.farm.location}, this scenario estimates ৳${mathResult.expectedProfitBdt.toLocaleString()} profit with ${mathResult.diseaseRiskPct}% disease pressure (water ৳${mathResult.waterCost}, labor ৳${mathResult.laborCost}).`;

  const opportunities = bn
    ? [
        rainy
          ? `বৃষ্টির কারণে সেচের চাহিদা ${mathResult.wateringLiters} লিটারে নেমে আসায় পানির খরচ বাঁচবে।`
          : `বৃষ্টির সম্ভাবনা কম থাকায় জমিতে কাজ ও ফসল তোলার সময়সূচি ঠিক রাখা সহজ হবে।`,
        controls.greensPriceChange >= 0
          ? `বাজারদর +${controls.greensPriceChange}% বাড়লে পাত সবজি ও তাজা ফসল বিক্রিতে বাড়তি আয় হবে।`
          : `শ্রমের সময় ${controls.laborHours} ঘণ্টায় সীমিত রেখে গুরুত্বপূর্ণ জমিতে মনোযোগ দেওয়া যাবে।`,
      ]
    : [
        rainy
          ? `Higher rain probability reduces irrigation demand to ${mathResult.wateringLiters} L, saving pump costs at ৳${controls.waterPrice}/100L.`
          : `Dry weather (${controls.rainProbability}% rain) supports steady field access and clean harvesting windows.`,
        controls.greensPriceChange >= 0
          ? `A ${controls.greensPriceChange >= 0 ? "+" : ""}${controls.greensPriceChange}% crop price shift boosts expected net return to ৳${mathResult.expectedProfitBdt.toLocaleString()}.`
          : `Keeping labor at ${controls.laborHours} hr preserves margin while prioritizing high-value plots.`,
      ];

  const risks = bn
    ? [
        mathResult.diseaseRiskPct >= 70
          ? `রোগের ঝুঁকি ${mathResult.diseaseRiskPct}% — ভেজা অবস্থায় পাতায় ছত্রাক দ্রুত ছড়াতে পারে।`
          : `বর্তমান আর্দ্রতায় রোগের ঝুঁকি ${mathResult.diseaseRiskPct}% রয়েছে, নিয়মিত পাতা পর্যবেক্ষণ দরকার।`,
        driest
          ? `${driest.name}-এর আর্দ্রতা ${driest.moisturePct}% হওয়ায় পানির ঘাটতি বা খরচের চাপ আগে এই প্লটে পড়তে পারে।`
          : `পানির মূল্য ৳${controls.waterPrice} হলে অতিরিক্ত সেচে মুনাফা কমে যেতে পারে।`,
      ]
    : [
        mathResult.diseaseRiskPct >= 70
          ? `Simulated disease risk reaches ${mathResult.diseaseRiskPct}%, elevating blight/fungal spread if drainage lags.`
          : `Disease pressure sits at ${mathResult.diseaseRiskPct}%, requiring routine morning leaf checks.`,
        driest
          ? `${driest.name} (${driest.crop}, ${driest.moisturePct}% moisture) is most exposed if water costs rise to ৳${controls.waterPrice}/100L.`
          : `Water pricing at ৳${controls.waterPrice}/100L narrows profit if applied outside root zones.`,
      ];

  const recommendedActions: WhatIfAiAction[] = [
    {
      title: bn
        ? driest
          ? `${driest.name}-কে অগ্রাধিকার দিন`
          : "সকালের সেচ সমন্বয় করুন"
        : driest
          ? `Prioritize ${driest.name} (${driest.crop})`
          : "Adjust morning watering schedule",
      detail: bn
        ? rainy
          ? `বৃষ্টির আগে হালকা সেচ দিয়ে মূল জমিতে নালা পরিষ্কার রাখুন।`
          : `${mathResult.wateringLiters} লিটার বরাদ্দ থেকে সবচেয়ে শুকনো জমিতে আগে সেচ দিন।`
        : rainy
          ? `Hold heavy pumping before rain arrives and verify drainage along plot borders.`
          : `Direct most of the ${mathResult.wateringLiters} L allocation to the driest beds before midday heat.`,
      priority: "high",
    },
    {
      title: bn ? "সার ও বাজার পরিকল্পনা" : "Time fertilizer & harvest sales",
      detail: bn
        ? rainy
          ? `সার প্রয়োগ (${mathResult.fertilizerKg} কেজি) বৃষ্টির পরের জন্য স্থগিত রেখে ধুয়ে যাওয়া রোধ করুন।`
          : `${mathResult.fertilizerKg} কেজি সুষম সার ভাগে ভাগে প্রয়োগ করে ${crops}-এর ফলন বজায় রাখুন।`
        : rainy
          ? `Split or delay the ${mathResult.fertilizerKg} kg fertilizer dose until runoff risk passes.`
          : `Apply the ${mathResult.fertilizerKg} kg nutrient dose alongside morning irrigation to maximize uptake.`,
      priority: "medium",
    },
  ];

  return {
    headline,
    summary,
    opportunities,
    risks,
    recommendedActions,
    source: "fallback",
    model: null,
    locale,
    farmName: state.farm.name,
    farmLocation: state.farm.location,
    analyzedAt: new Date().toISOString(),
    cached: false,
  };
}

type RawWhatIfAiResponse = {
  headline?: unknown;
  summary?: unknown;
  opportunities?: unknown;
  risks?: unknown;
  recommendedActions?: Array<{
    title?: unknown;
    detail?: unknown;
    priority?: unknown;
  }>;
};

function normalizePriority(value: unknown): "high" | "medium" | "low" {
  if (value === "high" || value === "low") return value;
  return "medium";
}

function isValidCachedWhatIf(value: unknown): value is WhatIfAiAnalysis {
  if (typeof value !== "object" || value === null) return false;
  const obj = value as Record<string, unknown>;
  return (
    typeof obj.headline === "string" &&
    typeof obj.summary === "string" &&
    Array.isArray(obj.opportunities) &&
    Array.isArray(obj.risks) &&
    Array.isArray(obj.recommendedActions)
  );
}

export async function getOrComputeWhatIfAiAnalysis(
  sql: Database,
  userId: string,
  state: FieldState,
  controls: WhatIfControls,
  mathResult: WhatIfResult,
  locale: AgentLocale,
): Promise<WhatIfAiAnalysis> {
  const fingerprint = buildWhatIfFingerprint(state, controls, locale);

  try {
    const rows = await sql`
      SELECT data, updated_at
      FROM what_if_ai_analyses
      WHERE user_id = ${userId}
        AND farm_id = ${state.farm.id}
        AND locale = ${locale}
        AND fingerprint = ${fingerprint}
      LIMIT 1
    `;
    if (rows.length > 0) {
      const row = rows[0];
      const updatedMs = new Date(row.updated_at as string | Date).getTime();
      const isFresh =
        Number.isFinite(updatedMs) && Date.now() - updatedMs < WHAT_IF_CACHE_TTL_MS;

      if (isFresh && isValidCachedWhatIf(row.data)) {
        const cached = row.data;
        if (cached.source === "gemini" || !isGeminiConfigured()) {
          return { ...cached, cached: true };
        }
      }
    }
  } catch {
    // Cache read failed; compute cleanly.
  }

  let analysis: WhatIfAiAnalysis | null = null;

  if (isGeminiConfigured()) {
    const languageRule =
      locale === "bn"
        ? "Write all text fields in natural, farmer-friendly Bangla (বাংলা)."
        : "Write all text fields in clear, practical English.";

    const prompt = `You are AgroMind AI, a precision farm advisor in Bangladesh analyzing a "What-If" simulation for an active farm.
${languageRule}
STRICT RULES:
- Use plain text only. NEVER use HTML tags (like <b>) or Markdown formatting.
- Ground every point in the farm's actual plots, crops, location, weather, AND the simulated slider numbers and financial outputs below. Do not invent plot names or metrics.
- Return ONLY valid JSON with shape:
{
  "headline": "Short 1-sentence strategic verdict",
  "summary": "2-3 sentence synthesis tying the sliders to the farm's specific plots and crops",
  "opportunities": ["2 concise strings highlighting upside from this scenario"],
  "risks": ["2 concise strings highlighting key risks or bottlenecks"],
  "recommendedActions": [
    {
      "title": "Short concrete action title",
      "detail": "1-2 sentence explanation naming specific plots/crops",
      "priority": "high" | "medium" | "low"
    }
  ]
}

Active Farm & Live State JSON:
${JSON.stringify({
  farm: {
    name: state.farm.name,
    location: state.farm.location,
    primaryCrop: state.farm.crop,
  },
  plots: state.fields.map((f) => ({
    name: f.name,
    crop: f.crop,
    areaAcres: f.areaAcres,
    moisturePct: f.moisturePct,
    nitrogen: f.nitrogen,
  })),
  weatherForecast: state.weatherForecast.slice(0, 3),
  marketPrices: state.marketPrices.slice(0, 4),
})}

Simulated Sliders & Computed Math Result:
${JSON.stringify({ controls, mathResult })}`;

    const raw = await callGeminiJson<RawWhatIfAiResponse>(prompt, { temperature: 0 });
    if (
      raw &&
      typeof raw.headline === "string" &&
      raw.headline.trim() &&
      typeof raw.summary === "string" &&
      raw.summary.trim()
    ) {
      const fallback = buildFallbackWhatIfAiAnalysis(
        state,
        controls,
        mathResult,
        locale,
      );
      const opportunities = Array.isArray(raw.opportunities)
        ? raw.opportunities
            .filter((v): v is string => typeof v === "string" && v.trim().length > 0)
            .slice(0, 3)
            .map(sanitizePlainText)
        : [];
      const risks = Array.isArray(raw.risks)
        ? raw.risks
            .filter((v): v is string => typeof v === "string" && v.trim().length > 0)
            .slice(0, 3)
            .map(sanitizePlainText)
        : [];
      const recommendedActions = Array.isArray(raw.recommendedActions)
        ? raw.recommendedActions
            .slice(0, 3)
            .map((a): WhatIfAiAction | null => {
              if (!a || typeof a.title !== "string" || typeof a.detail !== "string") {
                return null;
              }
              return {
                title: sanitizePlainText(a.title),
                detail: sanitizePlainText(a.detail),
                priority: normalizePriority(a.priority),
              };
            })
            .filter((a): a is WhatIfAiAction => Boolean(a && a.title && a.detail))
        : [];

      analysis = {
        headline: sanitizePlainText(raw.headline),
        summary: sanitizePlainText(raw.summary),
        opportunities:
          opportunities.length > 0 ? opportunities : fallback.opportunities,
        risks: risks.length > 0 ? risks : fallback.risks,
        recommendedActions:
          recommendedActions.length > 0
            ? recommendedActions
            : fallback.recommendedActions,
        source: "gemini",
        model: getGeminiModelName(),
        locale,
        farmName: state.farm.name,
        farmLocation: state.farm.location,
        analyzedAt: new Date().toISOString(),
        cached: false,
      };
    }
  }

  if (!analysis) {
    analysis = buildFallbackWhatIfAiAnalysis(state, controls, mathResult, locale);
  }

  try {
    await sql`
      INSERT INTO what_if_ai_analyses (user_id, farm_id, locale, fingerprint, data, updated_at)
      VALUES (
        ${userId},
        ${state.farm.id},
        ${locale},
        ${fingerprint},
        ${JSON.stringify(analysis)}::jsonb,
        NOW()
      )
      ON CONFLICT (user_id, farm_id, locale, fingerprint)
      DO UPDATE SET
        data = EXCLUDED.data,
        updated_at = NOW()
    `;
  } catch {
    // Non-fatal cache write.
  }

  return analysis;
}
