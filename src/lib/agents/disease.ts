import crypto from "node:crypto";
import type { getDatabase } from "@/lib/database";
import type { DiseaseRisk, Farm, FieldPlot, WeatherDay } from "@/mocks/types";
import {
  callGeminiJson,
  getGeminiModelName,
  isGeminiConfigured,
} from "./geminiClient";
import type {
  AgentLocale,
  DiseaseAnalysisResult,
} from "./types";

type Database = Awaited<ReturnType<typeof getDatabase>>;

export const HIGH_DISEASE_RISK_THRESHOLD = 70;
const DISEASE_CACHE_TTL_MS = 6 * 60 * 60 * 1000;

export function sanitizePlainText(text: string): string {
  return text
    .replace(/<\/?[a-z][^>]*>/gi, "")
    .replace(/\*\*/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function classifyDiseaseSeverity(
  probabilityPct: number,
): "high" | "medium" | "low" {
  if (probabilityPct >= HIGH_DISEASE_RISK_THRESHOLD) return "high";
  if (probabilityPct >= 40) return "medium";
  return "low";
}

function clampPct(value: number): number {
  if (!Number.isFinite(value)) return 25;
  return Math.max(5, Math.min(98, Math.round(value)));
}

function buildProbabilityHistory(currentPct: number): number[] {
  const end = clampPct(currentPct);
  const offsets = [-12, -9, -7, -5, -3, -1, 0];
  return offsets.map((delta) => clampPct(end + delta));
}

export function buildDiseaseFingerprint(
  farm: Farm,
  fields: FieldPlot[],
  forecast: WeatherDay[],
): string {
  const payload = {
    location: farm.location.trim().toLowerCase(),
    lat: typeof farm.latitude === "number" ? Number(farm.latitude.toFixed(2)) : null,
    lon: typeof farm.longitude === "number" ? Number(farm.longitude.toFixed(2)) : null,
    fields: [...fields]
      .map((f) => ({
        crop: f.crop.trim().toLowerCase(),
        moistureBucket: Math.round(f.moisturePct / 5) * 5,
        phBucket: Math.round(f.ph * 2) / 2,
      }))
      .sort((a, b) =>
        `${a.crop}:${a.moistureBucket}`.localeCompare(`${b.crop}:${b.moistureBucket}`),
      ),
    forecast: forecast.slice(0, 3).map((d) => ({
      tempBucket: Math.round(d.tempC / 2) * 2,
      humidityBucket: Math.round(d.humidityPct / 5) * 5,
      rainBucket: Math.round(d.rainChancePct / 10) * 10,
    })),
  };

  return crypto
    .createHash("sha256")
    .update(JSON.stringify(payload))
    .digest("hex")
    .slice(0, 24);
}

export function computeFallbackDiseaseRisks(
  farm: Farm,
  fields: FieldPlot[],
  forecast: WeatherDay[],
  locale: AgentLocale,
): DiseaseAnalysisResult {
  const nextDays = forecast.slice(0, 3);
  const maxHumidity = Math.max(
    60,
    ...nextDays.map((d) => d.humidityPct ?? 65),
  );
  const maxRain = Math.max(0, ...nextDays.map((d) => d.rainChancePct ?? 20));
  const maxTemp = Math.max(22, ...nextDays.map((d) => d.tempC ?? 28));

  const humidityBoost =
    maxHumidity >= 85 ? 24 : maxHumidity >= 75 ? 16 : maxHumidity >= 65 ? 8 : 2;
  const rainBoost = maxRain >= 70 ? 18 : maxRain >= 50 ? 10 : 3;

  const cropGroups = new Map<string, FieldPlot[]>();
  for (const field of fields) {
    const key = field.crop.trim() || farm.crop || "Mixed crops";
    const list = cropGroups.get(key) ?? [];
    list.push(field);
    cropGroups.set(key, list);
  }

  const ricePlots = fields.filter((f) => /rice|boro|aman|aus|paddy/i.test(f.crop));
  const lemonPlots = fields.filter((f) => /lemon|citrus|malta|orange/i.test(f.crop));
  const greensPlots = fields.filter((f) =>
    /green|spinach|shak|leaf|lettuce|cabbage/i.test(f.crop),
  );
  const solPlots = fields.filter((f) =>
    /potato|tomato|brinjal|eggplant/i.test(f.crop),
  );
  const dryPlots = [...fields]
    .filter((f) => f.moisturePct < 35)
    .sort((a, b) => a.moisturePct - b.moisturePct);

  const candidates: DiseaseRisk[] = [];
  const bn = locale === "bn";

  if (ricePlots.length > 0) {
    const prob = clampPct(34 + humidityBoost + rainBoost);
    const plotNames = ricePlots.map((p) => p.name);
    candidates.push({
      name: bn ? "পাতায় দাগ ও ব্লাস্ট ঝুঁকি (ধান)" : "Rice Leaf Blight & Blast",
      probabilityPct: prob,
      severity: classifyDiseaseSeverity(prob),
      affectedCrops: [...new Set(ricePlots.map((p) => p.crop))],
      affectedPlots: plotNames,
      plainTalk: bn
        ? `${farm.location}-এ আর্দ্রতা ${maxHumidity}% এবং বৃষ্টির সম্ভাবনা ${maxRain}% থাকায় ধানের পাতায় ছত্রাক বা ব্লাস্ট ছড়াতে পারে।`
        : `High humidity (${maxHumidity}%) and ${maxRain}% rain chance around ${farm.location} favor bacterial leaf blight and blast on rice edges.`,
      advice: bn
        ? "বেশি ইউরিয়া প্রয়োগ বন্ধ রাখুন, আইলের আগাছা পরিষ্কার করুন এবং পাতার ডগা পরীক্ষা করুন।"
        : "Hold excess nitrogen, keep bund edges clear for airflow, and inspect lower rice blades early morning.",
      probabilityHistory: buildProbabilityHistory(prob),
    });
  }

  if (lemonPlots.length > 0) {
    const prob = clampPct(30 + humidityBoost + Math.round(rainBoost * 0.8));
    candidates.push({
      name: bn ? "লেবুর ক্যাঙ্কার ও লিফ মাইনার" : "Citrus Canker & Leaf Miner",
      probabilityPct: prob,
      severity: classifyDiseaseSeverity(prob),
      affectedCrops: [...new Set(lemonPlots.map((p) => p.crop))],
      affectedPlots: lemonPlots.map((p) => p.name),
      plainTalk: bn
        ? `আর্দ্র আবহাওয়া ও বৃষ্টির ঝাপটায় ${lemonPlots.map((p) => p.name).join(", ")}-এর কচি পাতায় ক্যাঙ্কারের ঝুঁকি বেড়েছে।`
        : `Humid spells (${maxHumidity}%) and rain splash increase canker lesions and miner tracks on tender citrus flushes.`,
      advice: bn
        ? "আক্রান্ত শুকনো ডাল ছাঁটাই করুন এবং বৃষ্টির পর কপার-ভিত্তিক বালাইনাশক বা নিম তেল স্প্রে বিবেচনা করুন।"
        : "Prune infected twigs and apply preventive copper spray or neem oil after showers stop.",
      probabilityHistory: buildProbabilityHistory(prob),
    });
  }

  if (greensPlots.length > 0) {
    const mildBoost = maxTemp >= 22 && maxTemp <= 33 ? 8 : 3;
    const prob = clampPct(28 + humidityBoost + mildBoost);
    candidates.push({
      name: bn ? "পাউডারি ও ডাউনি মিলডিউ" : "Powdery & Downy Mildew",
      probabilityPct: prob,
      severity: classifyDiseaseSeverity(prob),
      affectedCrops: [...new Set(greensPlots.map((p) => p.crop))],
      affectedPlots: greensPlots.map((p) => p.name),
      plainTalk: bn
        ? `ভ্যাপসা আবহাওয়ায় ${greensPlots.map((p) => p.name).join(", ")}-এর পাতায় সাদা বা হলুদ ছোপ ধরার ঝুঁকি রয়েছে।`
        : `Warm humidity (${maxHumidity}% at ${maxTemp}°C) leaves leafy greens vulnerable to white mildew spots.`,
      advice: bn
        ? "বিকেলে পাতায় পানি দেওয়া এড়িয়ে চলুন এবং গোড়ায় বাতাস চলাচলের ব্যবস্থা রাখুন।"
        : "Water at the root zone in the morning only and thin crowded stems for ventilation.",
      probabilityHistory: buildProbabilityHistory(prob),
    });
  }

  if (solPlots.length > 0) {
    const prob = clampPct(36 + humidityBoost + rainBoost);
    candidates.push({
      name: bn ? "নাবি ধ্বসা রোগ (ব্লাইট)" : "Late Blight & Collar Rot",
      probabilityPct: prob,
      severity: classifyDiseaseSeverity(prob),
      affectedCrops: [...new Set(solPlots.map((p) => p.crop))],
      affectedPlots: solPlots.map((p) => p.name),
      plainTalk: bn
        ? `উচ্চ আর্দ্রতা (${maxHumidity}%) ও মেঘলা আবহাওয়ায় আলু/টমেটো গাছে নাবি ধ্বসা দ্রুত ছড়াতে পারে।`
        : `Cloudy humid weather (${maxHumidity}% humidity) elevates late blight spread across solanaceous beds.`,
      advice: bn
        ? "খেতের নিষ্কাশন নালা পরিষ্কার রাখুন এবং পাতায় কালচে দাগ দেখলেই ব্যবস্থা নিন।"
        : "Clear drainage furrows immediately and remove spotted lower leaves to slow spread.",
      probabilityHistory: buildProbabilityHistory(prob),
    });
  }

  if (dryPlots.length > 0) {
    const driest = dryPlots[0];
    const drynessPenalty = Math.max(0, 35 - driest.moisturePct) * 2;
    const heatBoost = maxTemp >= 31 ? 12 : 4;
    const prob = clampPct(34 + drynessPenalty + heatBoost);
    candidates.push({
      name: bn ? "শিকড়ের চাপ ও শুষ্কতা জনিত দুর্বলতা" : "Dry Root Stress & Wilt",
      probabilityPct: prob,
      severity: classifyDiseaseSeverity(prob),
      affectedCrops: [...new Set(dryPlots.map((p) => p.crop))],
      affectedPlots: dryPlots.map((p) => p.name),
      plainTalk: bn
        ? `${driest.name}-এর মাটির আর্দ্রতা কমে ${driest.moisturePct}% হয়েছে, যা চারাকে শুষ্ক চাপ ও রোগের প্রতি সংবেদনশীল করছে।`
        : `${driest.name} (${driest.crop}) dropped to ${driest.moisturePct}% moisture, weakening roots against secondary wilt.`,
      advice: bn
        ? "সকালের দিকে হালকা সেচ দিন এবং মাটির আর্দ্রতা ধরে রাখতে মালচিং ব্যবহার করুন।"
        : "Give a light morning soak at the base and add mulch to retain moisture.",
      probabilityHistory: buildProbabilityHistory(prob),
    });
  }

  // Add crop-specific baseline entries for custom crops not covered above.
  for (const [cropName, cropPlots] of cropGroups.entries()) {
    if (candidates.length >= 3) break;
    const alreadyCovered = candidates.some((c) =>
      c.affectedCrops?.includes(cropName),
    );
    if (alreadyCovered) continue;

    const prob = clampPct(26 + humidityBoost + Math.round(rainBoost * 0.6));
    candidates.push({
      name: bn
        ? `${cropName}: পাতার দাগ ও ছত্রাক ঝুঁকি`
        : `${cropName} Foliar Fungal Spot`,
      probabilityPct: prob,
      severity: classifyDiseaseSeverity(prob),
      affectedCrops: [cropName],
      affectedPlots: cropPlots.map((p) => p.name),
      plainTalk: bn
        ? `${farm.location}-এর বর্তমান আর্দ্রতা (${maxHumidity}%) ও তাপমাত্রায় (${maxTemp}°সে) ${cropName}-এ পাতার দাগ দেখা দিতে পারে।`
        : `At ${maxHumidity}% humidity and ${maxTemp}°C in ${farm.location}, ${cropName} canopies can develop early leaf spots.`,
      advice: bn
        ? "সকালে গাছের নিচের পাতা পরীক্ষা করুন এবং পানি জমে থাকলে বের করে দিন।"
        : "Inspect lower leaves after dawn and avoid standing water around stems.",
      probabilityHistory: buildProbabilityHistory(prob),
    });
  }

  // Ensure at least 3 entries for the 3-column Weather UI grid.
  const genericPool: DiseaseRisk[] = [
    {
      name: bn ? "রস চুষে খাওয়া পোকা (জাব/সাদা মাছি)" : "Sap-Sucking Pests (Aphids & Whitefly)",
      probabilityPct: clampPct(24 + (maxTemp >= 28 ? 14 : 6) + (maxRain < 45 ? 10 : 0)),
      severity: "low",
      affectedCrops: [...cropGroups.keys()],
      affectedPlots: fields.slice(0, 2).map((f) => f.name),
      plainTalk: bn
        ? `উষ্ণ আবহাওয়ায় (${maxTemp}°সে) কচি ডগার নিচে জাব পোকা ও সাদা মাছির উপদ্রব বাড়তে পারে।`
        : `Warm ${maxTemp}°C daytime spells encourage aphids and whiteflies under fresh shoots.`,
      advice: bn
        ? "হলুদ আঠালো ফাঁদ ব্যবহার করুন এবং প্রয়োজনে নিম তেল স্প্রে করুন।"
        : "Set yellow sticky traps and spot-spray neem solution under leaves if clusters appear.",
      probabilityHistory: buildProbabilityHistory(36),
    },
    {
      name: bn ? "গোড়া পচা ছত্রাক ঝুঁকি" : "Damping-Off & Root Rot Risk",
      probabilityPct: clampPct(22 + humidityBoost + Math.round(rainBoost * 0.7)),
      severity: "low",
      affectedCrops: [...cropGroups.keys()],
      affectedPlots: fields.map((f) => f.name).slice(0, 2),
      plainTalk: bn
        ? `বৃষ্টির (${maxRain}%) পর মাটিতে পানি জমে থাকলে গাছের গোড়ায় পচন ধরতে পারে।`
        : `With ${maxRain}% rain likelihood, poor furrow drainage can trigger stem-base rot.`,
      advice: bn
        ? "জমির চারপাশের পানি নিষ্কাশন নালা পরিষ্কার রাখুন।"
        : "Keep field drainage channels open before showers arrive.",
      probabilityHistory: buildProbabilityHistory(34),
    },
  ];

  for (const fallbackItem of genericPool) {
    if (candidates.length >= 3) break;
    if (!candidates.some((c) => c.name === fallbackItem.name)) {
      fallbackItem.severity = classifyDiseaseSeverity(fallbackItem.probabilityPct);
      fallbackItem.probabilityHistory = buildProbabilityHistory(fallbackItem.probabilityPct);
      candidates.push(fallbackItem);
    }
  }

  const risks = candidates
    .sort((a, b) => b.probabilityPct - a.probabilityPct)
    .slice(0, 3);
  const highRiskCount = risks.filter(
    (r) => r.probabilityPct >= HIGH_DISEASE_RISK_THRESHOLD,
  ).length;
  const top = risks[0];

  const summary = bn
    ? `${farm.location}-এর ${fields.length}টি জমির ফসল ও আবহাওয়ার পূর্বাভাস অনুযায়ী সবচেয়ে বড় ঝুঁকি: ${top?.name ?? "ফসলের চাপ"} (${top?.probabilityPct ?? 0}%)।`
    : `Based on ${farm.location} weather (${maxHumidity}% max humidity, ${maxRain}% rain chance) and ${fields.length} active plot(s), top watch item is ${top?.name ?? "crop stress"} (${top?.probabilityPct ?? 0}%).`;

  return {
    risks,
    meta: {
      summary,
      source: "fallback",
      model: null,
      analyzedAt: new Date().toISOString(),
      locale,
      cached: false,
      highRiskCount,
    },
  };
}

type RawDiseaseResponse = {
  summary?: unknown;
  risks?: Array<{
    name?: unknown;
    probabilityPct?: unknown;
    affectedCrops?: unknown;
    affectedPlots?: unknown;
    plainTalk?: unknown;
    advice?: unknown;
  }>;
};

export async function analyzeDiseasesWithAI(
  farm: Farm,
  fields: FieldPlot[],
  forecast: WeatherDay[],
  locale: AgentLocale,
): Promise<DiseaseAnalysisResult> {
  if (!isGeminiConfigured()) {
    return computeFallbackDiseaseRisks(farm, fields, forecast, locale);
  }

  const languageRule =
    locale === "bn"
      ? "Write all text fields in natural, farmer-friendly Bangla (বাংলা). Keep crop/plot names accurate."
      : "Write all text fields in clear, concise practical English.";

  const contextJson = JSON.stringify({
    farm: {
      name: farm.name,
      location: farm.location,
      latitude: farm.latitude,
      longitude: farm.longitude,
      primaryCrop: farm.crop,
    },
    plots: fields.map((f) => ({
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
    weatherForecast: forecast.slice(0, 4),
  });

  const prompt = `You are an agronomy plant-pathology specialist for farms in Bangladesh.
Analyze the active farm location, multi-day weather forecast, crop types, and soil readings below to identify the 3 most relevant plant disease or crop-stress risks right now.

${languageRule}
STRICT RULES:
- Use plain text only. NEVER include HTML tags (like <b>) or Markdown syntax.
- Base risks strictly on the crops actually growing in the farm's plots and the forecast/soil metrics provided. Do not invent sensor readings.
- Return realistic probabilities between 5 and 95 (only score >= 70 if weather and crop/soil conditions strongly indicate severe pressure).
- Return ONLY valid JSON with shape:
{
  "summary": "1-2 sentence overall disease outlook for this farm location",
  "risks": [
    {
      "name": "Specific disease or stress name",
      "probabilityPct": 0-100 number,
      "affectedCrops": ["Crop name"],
      "affectedPlots": ["Plot name"],
      "plainTalk": "1-2 short sentences explaining why this risk is present given the location weather and crop/soil state",
      "advice": "1-2 concrete preventive actions for the farmer"
    }
  ]
}

Farm & Weather Data JSON:
${contextJson}`;

  const raw = await callGeminiJson<RawDiseaseResponse>(prompt, { temperature: 0 });
  if (!raw || !Array.isArray(raw.risks) || raw.risks.length === 0) {
    return computeFallbackDiseaseRisks(farm, fields, forecast, locale);
  }

  const parsed: DiseaseRisk[] = raw.risks
    .slice(0, 3)
    .map((item): DiseaseRisk | null => {
      if (!item || typeof item.name !== "string" || !item.name.trim()) {
        return null;
      }
      const prob = clampPct(Number(item.probabilityPct));
      const affectedCrops = Array.isArray(item.affectedCrops)
        ? item.affectedCrops
            .filter((v): v is string => typeof v === "string" && v.trim().length > 0)
            .map((v) => sanitizePlainText(v))
        : [];
      const affectedPlots = Array.isArray(item.affectedPlots)
        ? item.affectedPlots
            .filter((v): v is string => typeof v === "string" && v.trim().length > 0)
            .map((v) => sanitizePlainText(v))
        : [];

      return {
        name: sanitizePlainText(item.name),
        probabilityPct: prob,
        severity: classifyDiseaseSeverity(prob),
        affectedCrops,
        affectedPlots,
        plainTalk:
          typeof item.plainTalk === "string" && item.plainTalk.trim()
            ? sanitizePlainText(item.plainTalk)
            : "",
        advice:
          typeof item.advice === "string" && item.advice.trim()
            ? sanitizePlainText(item.advice)
            : "",
        probabilityHistory: buildProbabilityHistory(prob),
      };
    })
    .filter((item): item is DiseaseRisk => Boolean(item && item.plainTalk && item.advice))
    .sort((a, b) => b.probabilityPct - a.probabilityPct);

  if (parsed.length === 0) {
    return computeFallbackDiseaseRisks(farm, fields, forecast, locale);
  }

  const fallback = computeFallbackDiseaseRisks(farm, fields, forecast, locale);
  while (parsed.length < 3 && fallback.risks.length > 0) {
    const extra = fallback.risks.find(
      (f) => !parsed.some((p) => p.name.toLowerCase() === f.name.toLowerCase()),
    );
    if (!extra) break;
    parsed.push(extra);
  }

  const highRiskCount = parsed.filter(
    (r) => r.probabilityPct >= HIGH_DISEASE_RISK_THRESHOLD,
  ).length;
  const summary =
    typeof raw.summary === "string" && raw.summary.trim()
      ? sanitizePlainText(raw.summary)
      : fallback.meta.summary;

  return {
    risks: parsed,
    meta: {
      summary,
      source: "gemini",
      model: getGeminiModelName(),
      analyzedAt: new Date().toISOString(),
      locale,
      cached: false,
      highRiskCount,
    },
  };
}

function isValidCachedAnalysis(value: unknown): value is DiseaseAnalysisResult {
  if (typeof value !== "object" || value === null) return false;
  const obj = value as Record<string, unknown>;
  return (
    Array.isArray(obj.risks) &&
    obj.risks.length > 0 &&
    typeof obj.meta === "object" &&
    obj.meta !== null
  );
}

export async function getOrComputeDiseaseAnalysis(
  sql: Database,
  userId: string,
  farm: Farm,
  fields: FieldPlot[],
  forecast: WeatherDay[],
  locale: AgentLocale,
  options?: { forceRefresh?: boolean },
): Promise<DiseaseAnalysisResult> {
  const fingerprint = buildDiseaseFingerprint(farm, fields, forecast);

  try {
    const rows = await sql`
      SELECT fingerprint, data, updated_at
      FROM disease_analyses
      WHERE user_id = ${userId}
        AND farm_id = ${farm.id}
        AND locale = ${locale}
      LIMIT 1
    `;

    if (rows.length > 0) {
      const row = rows[0];
      const updatedMs = new Date(row.updated_at as string | Date).getTime();
      const isFresh =
        Number.isFinite(updatedMs) && Date.now() - updatedMs < DISEASE_CACHE_TTL_MS;

      if (
        row.fingerprint === fingerprint &&
        isFresh &&
        isValidCachedAnalysis(row.data)
      ) {
        const cachedData = row.data;
        const canSkipCompute =
          !options?.forceRefresh ||
          cachedData.meta.source === "gemini" ||
          !isGeminiConfigured();

        if (canSkipCompute) {
          return {
            risks: cachedData.risks,
            meta: {
              ...cachedData.meta,
              cached: true,
              highRiskCount: cachedData.risks.filter(
                (r) => r.probabilityPct >= HIGH_DISEASE_RISK_THRESHOLD,
              ).length,
            },
          };
        }
      }
    }
  } catch {
    // Non-fatal cache read; proceed to compute cleanly.
  }

  const fresh = await analyzeDiseasesWithAI(farm, fields, forecast, locale);

  try {
    await sql`
      INSERT INTO disease_analyses (user_id, farm_id, locale, fingerprint, data, updated_at)
      VALUES (
        ${userId},
        ${farm.id},
        ${locale},
        ${fingerprint},
        ${JSON.stringify(fresh)}::jsonb,
        NOW()
      )
      ON CONFLICT (user_id, farm_id, locale)
      DO UPDATE SET
        fingerprint = EXCLUDED.fingerprint,
        data = EXCLUDED.data,
        updated_at = NOW()
    `;
  } catch {
    // Non-fatal cache write; still return computed analysis.
  }

  return fresh;
}
