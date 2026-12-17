import { parsePlanActions } from "@/lib/farmValidation";
import type { PlanAction } from "@/mocks/types";
import {
  callGeminiJson,
  getGeminiModelName,
  isGeminiConfigured,
} from "./geminiClient";
import type {
  AgentLocale,
  ConflictResolution,
  FieldState,
  GeneratedPlanResult,
  SpecialistReport,
  SpecialistRole,
} from "./types";

function compactStateJson(state: FieldState) {
  return JSON.stringify({
    farm: {
      name: state.farm.name,
      location: state.farm.location,
      crop: state.farm.crop,
    },
    fields: state.fields.map((f) => ({
      id: f.id,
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
    soilReadings: state.soilReadings.slice(0, 5),
    weatherForecast: state.weatherForecast.slice(0, 3),
    diseaseRisks: state.diseaseRisks,
    marketPrices: state.marketPrices.map((m) => ({
      crop: m.crop,
      unit: m.unit,
      priceBdt: m.priceBdt,
      changePct: m.changePct,
    })),
    recentOutcomes: state.recentOutcomes.map((o) => ({
      actionTitle: o.actionTitle,
      rating: o.rating,
      note: o.note,
    })),
  });
}

function isSpecialistPriority(
  value: unknown,
): value is SpecialistReport["priority"] {
  return value === "high" || value === "medium" || value === "low";
}

function sanitizeSpecialistReport(
  role: SpecialistRole,
  raw: unknown,
): SpecialistReport | null {
  if (typeof raw !== "object" || raw === null) return null;
  const record = raw as Record<string, unknown>;
  const headline =
    typeof record.headline === "string" ? record.headline.trim() : "";
  const recommendation =
    typeof record.recommendation === "string"
      ? record.recommendation.trim()
      : "";
  const rationale =
    typeof record.rationale === "string" ? record.rationale.trim() : "";
  if (!headline || !recommendation || !rationale) return null;

  return {
    agent: role,
    headline: headline.slice(0, 180),
    recommendation: recommendation.slice(0, 320),
    rationale: rationale.slice(0, 480),
    priority: isSpecialistPriority(record.priority) ? record.priority : "medium",
  };
}

function sanitizeConflicts(raw: unknown): ConflictResolution[] {
  if (!Array.isArray(raw)) return [];
  const conflicts: ConflictResolution[] = [];
  for (const item of raw.slice(0, 4)) {
    if (typeof item !== "object" || item === null) continue;
    const record = item as Record<string, unknown>;
    const topic = typeof record.topic === "string" ? record.topic.trim() : "";
    const positions =
      typeof record.positions === "string" ? record.positions.trim() : "";
    const resolution =
      typeof record.resolution === "string" ? record.resolution.trim() : "";
    if (topic && positions && resolution) {
      conflicts.push({
        topic: topic.slice(0, 180),
        positions: positions.slice(0, 360),
        resolution: resolution.slice(0, 360),
      });
    }
  }
  return conflicts;
}

function languageInstruction(locale: AgentLocale) {
  if (locale === "bn") {
    return "Language rule: Write ALL human-readable text values (headline, recommendation, rationale, summary, topic, positions, resolution, title, detail, why, expectedBenefit) in natural, farmer-friendly Bangla (বাংলা). Keep JSON property names, id, category, status, and priority strictly in English.";
  }
  return "Language rule: Write all human-readable text values in clear, farmer-friendly English.";
}

const SPECIALIST_PROMPTS: Record<SpecialistRole, string> = {
  weather_soil:
    "You are the Weather & Soil Specialist Agent for a smallholder farm in Bangladesh. Focus on soil moisture, NPK/pH readings, and the 3-day rain/temperature forecast.",
  pest_risk:
    "You are the Pest & Disease Risk Specialist Agent. Focus on humidity-driven blight/fungal risks, dry-soil root stress, and low-cost scouting.",
  irrigation_inputs:
    "You are the Irrigation & Input Efficiency Specialist Agent. Balance water/pump cost (BDT), fertilizer runoff risk before rain, and plot needs.",
  market_timing:
    "You are the Market Timing & Profitability Specialist Agent. Weigh crop market price trends (BDT), input costs, and past decision outcomes.",
};

async function runSpecialistAgent(
  role: SpecialistRole,
  stateJson: string,
  locale: AgentLocale,
): Promise<SpecialistReport | null> {
  const prompt = `${SPECIALIST_PROMPTS[role]}
${languageInstruction(locale)}

Farm state JSON:
${stateJson}

Respond with ONE JSON object matching this exact schema:
{
  "headline": "Short 5-10 word assessment",
  "recommendation": "Concrete action advice in plain language",
  "rationale": "Why this matters based on the exact numbers in the farm state",
  "priority": "high" | "medium" | "low"
}`;

  const raw = await callGeminiJson<Record<string, unknown>>(prompt);
  return sanitizeSpecialistReport(role, raw);
}

function buildDeterministicSpecialists(
  state: FieldState,
  locale: AgentLocale,
): SpecialistReport[] {
  const sortedByDry = [...state.fields].sort(
    (a, b) => a.moisturePct - b.moisturePct,
  );
  const driest = sortedByDry[0];
  const wettest = sortedByDry[sortedByDry.length - 1];
  const todayWx = state.weatherForecast[0];
  const tomorrowWx = state.weatherForecast[1] ?? todayWx;
  const topDisease = [...state.diseaseRisks].sort(
    (a, b) => b.probabilityPct - a.probabilityPct,
  )[0];
  const greens =
    state.marketPrices.find((p) => p.crop.toLowerCase().includes("greens")) ??
    state.marketPrices[0];
  const urea = state.marketPrices.find((p) =>
    p.crop.toLowerCase().includes("urea"),
  );

  const rainyTomorrow = (tomorrowWx?.rainChancePct ?? 0) >= 55;
  const dryPlot = Boolean(driest && driest.moisturePct < 35);
  const bn = locale === "bn";

  if (bn) {
    return [
      {
        agent: "weather_soil",
        headline: dryPlot
          ? `${driest.name}-এ আর্দ্রতা কম (${driest.moisturePct}%)`
          : "জমির আর্দ্রতা বর্তমানে স্থিতিশীল",
        recommendation: rainyTomorrow
          ? `কাল বৃষ্টির সম্ভাবনা ${tomorrowWx?.rainChancePct}% — ভারী সেচ বাদ দিন; ${driest?.name ?? "জমি"} ঝিমিয়ে পড়লে হালকা পানি দিন।`
          : `দুপুরের রোদ বাড়ার আগেই (${todayWx?.highC ?? 32}°C) ${driest?.name ?? "সবচেয়ে শুকনো জমিতে"} সেচ দিন।`,
        rationale: `আজ বৃষ্টির সম্ভাবনা ${todayWx?.rainChancePct ?? 15}% এবং কাল ${tomorrowWx?.rainChancePct ?? 20}%; ${wettest ? `${wettest.name}-এ আর্দ্রতা ${wettest.moisturePct}%` : "অন্য জমিতে আর্দ্রতা ভালো আছে"}।`,
        priority: dryPlot ? "high" : "medium",
      },
      {
        agent: "pest_risk",
        headline: topDisease
          ? `${topDisease.name} ঝুঁকি ${topDisease.probabilityPct}%`
          : "নিয়মিত ক্ষেত পরিদর্শন প্রয়োজন",
        recommendation:
          "সকালে ফসলের কিনারা ঘুরে দেখুন যাতে রোগের প্রাথমিক দাগ দ্রুত ধরা পড়ে।",
        rationale: `আগামীকাল বাতাসের আর্দ্রতা প্রায় ${tomorrowWx?.humidityPct ?? 70}% থাকতে পারে, যা রোগের ঝুঁকি প্রভাবিত করে।`,
        priority: (topDisease?.probabilityPct ?? 0) >= 40 ? "high" : "medium",
      },
      {
        agent: "irrigation_inputs",
        headline:
          driest && driest.nitrogen < 26
            ? `${driest.name}-এ নাইট্রোজেন কম (${driest.nitrogen} ppm)`
            : "আজ উপকরণ ব্যবহার হালকা রাখা যায়",
        recommendation: rainyTomorrow
          ? "বৃষ্টির আগে ইউরিয়া দেওয়া পিছিয়ে দিন যাতে সার ধুয়ে নষ্ট না হয়।"
          : `হালকা সেচের পর কম মাত্রায় ইউরিয়া দিন (${urea ? `৳${urea.priceBdt}/কেজি` : "পরিমিত মাত্রা"})।`,
        rationale:
          "অপ্রয়োজনীয় মোটর খরচ ও সার অপচয় কমিয়ে খামারের খরচ নিয়ন্ত্রণে রাখে।",
        priority: rainyTomorrow ? "medium" : "high",
      },
      {
        agent: "market_timing",
        headline: greens
          ? `${greens.crop} দর ৳${greens.priceBdt} (${greens.changePct >= 0 ? "+" : ""}${greens.changePct}%)`
          : "স্থানীয় বাজারের জন্য ফসলের মান রক্ষা করুন",
        recommendation: state.recentOutcomes.some((o) => o.rating === "hurt")
          ? "সাম্প্রতিক ফলাফল অনুযায়ী আজ নগদ খরচ সীমিত রাখুন।"
          : "দ্রুত বিক্রিযোগ্য শাকসবজির মান রক্ষা করতে আগে শুকনো জমির যত্ন নিন।",
        rationale:
          "দাম ও খরচ বিবেচনায় কম খরচে ফলন বাঁচানো নিট মুনাফা বাড়ায়।",
        priority: "medium",
      },
    ];
  }

  return [
    {
      agent: "weather_soil",
      headline: dryPlot
        ? `${driest.name} is thirsty at ${driest.moisturePct}% moisture`
        : "Plot moisture levels are currently stable",
      recommendation: rainyTomorrow
        ? `Hold heavy irrigation ahead of ${tomorrowWx?.rainChancePct}% rain chance tomorrow; keep ${driest?.name ?? "plots"} lightly topped up only if wilting.`
        : `Irrigate ${driest?.name ?? "the driest plot"} early before midday heat (${todayWx?.highC ?? 32}°C).`,
      rationale: `Today rain chance is ${todayWx?.rainChancePct ?? 15}% and tomorrow is ${tomorrowWx?.rainChancePct ?? 20}%; ${wettest ? `${wettest.name} sits at ${wettest.moisturePct}%` : "other plots hold moisture"}.`,
      priority: dryPlot ? "high" : "medium",
    },
    {
      agent: "pest_risk",
      headline: topDisease
        ? `${topDisease.name} risk at ${topDisease.probabilityPct}%`
        : "Routine scouting advised",
      recommendation:
        topDisease?.advice || "Walk crop borders in the morning to catch early spots.",
      rationale:
        topDisease?.plainTalk ||
        `Forecast humidity reaches ${tomorrowWx?.humidityPct ?? 70}%.`,
      priority: (topDisease?.probabilityPct ?? 0) >= 40 ? "high" : "medium",
    },
    {
      agent: "irrigation_inputs",
      headline:
        driest && driest.nitrogen < 26
          ? `${driest.name} nitrogen is low (${driest.nitrogen} ppm)`
          : "Input usage can stay light today",
      recommendation: rainyTomorrow
        ? "Delay broadcast urea until showers pass so fertilizer does not wash away."
        : `Pair light irrigation with a measured urea feed (${urea ? `৳${urea.priceBdt}/kg` : "low dose"}) on low-N plots.`,
      rationale:
        "Avoids wasting pump fuel and fertilizer while keeping BDT outlay under control.",
      priority: rainyTomorrow ? "medium" : "high",
    },
    {
      agent: "market_timing",
      headline: greens
        ? `${greens.crop} at ৳${greens.priceBdt} (${greens.changePct >= 0 ? "+" : ""}${greens.changePct}%)`
        : "Preserve harvest quality for local market",
      recommendation: state.recentOutcomes.some((o) => o.rating === "hurt")
        ? "Keep cash outlay conservative based on recent outcome feedback."
        : "Protect fast-turning leafy greens first so harvest quality holds steady.",
      rationale: greens
        ? "Protecting yield on higher-turnover crops beats delaying care when margins are tight."
        : "Focused low-cost actions protect net margin.",
      priority: "medium",
    },
  ];
}

export function buildDeterministicPlan(
  state: FieldState,
  specialistsOverride?: SpecialistReport[],
  locale: AgentLocale = "en",
): GeneratedPlanResult {
  const specialists =
    specialistsOverride && specialistsOverride.length > 0
      ? specialistsOverride
      : buildDeterministicSpecialists(state, locale);

  const sortedByDry = [...state.fields].sort(
    (a, b) => a.moisturePct - b.moisturePct,
  );
  const driest = sortedByDry[0];
  const wettest = sortedByDry[sortedByDry.length - 1];
  const tomorrowWx = state.weatherForecast[1] ?? state.weatherForecast[0];
  const rainyTomorrow = (tomorrowWx?.rainChancePct ?? 0) >= 55;
  const topDisease = [...state.diseaseRisks].sort(
    (a, b) => b.probabilityPct - a.probabilityPct,
  )[0];
  const ureaPrice =
    state.marketPrices.find((p) => p.crop.toLowerCase().includes("urea"))
      ?.priceBdt ?? 28;
  const bn = locale === "bn";

  const actions: PlanAction[] = [];
  const conflicts: ConflictResolution[] = [];

  if (driest) {
    if (rainyTomorrow) {
      actions.push({
        id: "ai-1",
        title: bn
          ? `${driest.name}-এ ভারী সেচ বাদ দিন; নালা পরিষ্কার করুন`
          : `Skip heavy soak on ${driest.name}; clear drainage`,
        detail: bn
          ? `কাল বৃষ্টির সম্ভাবনা ${tomorrowWx.rainChancePct}% — পানি বের হওয়ার পথ পরিষ্কার রাখুন এবং পাতা ঝিমিয়ে পড়লে হালকা পানি দিন।`
          : `Rain chance tomorrow is ${tomorrowWx.rainChancePct}% — keep channels clear and water only a light splash if leaves droop.`,
        why: bn
          ? `মাটির আর্দ্রতা ${driest.moisturePct}%, তবে কাল বৃষ্টির সম্ভাবনা বেশি থাকায় ~৳৯০ পাম্প খরচ বাঁচবে ও জলাবদ্ধতা এড়ানো যাবে।`
          : `Soil is at ${driest.moisturePct}%, but tomorrow's high rain odds save ~৳90 pump cost and prevent waterlogging ${driest.crop}.`,
        costBdt: 40,
        expectedBenefit: bn
          ? "পাম্প খরচ বাঁচান ও জলাবদ্ধতা থেকে শিকড় বাঁচান"
          : "Save pump cost & protect roots from standing water",
        category: "water",
        status: "pending",
      });
      conflicts.push({
        topic: bn
          ? `${driest.name}-এ এখন সেচ বনাম কালকের বৃষ্টির অপেক্ষা`
          : `Irrigate ${driest.name} now vs. wait for tomorrow's rain`,
        positions: bn
          ? `আবহাওয়া/মাটি এজেন্ট ${driest.moisturePct}% আর্দ্রতার কথা বলেছে, আর সেচ এজেন্ট জানিয়েছে ${tomorrowWx.rainChancePct}% বৃষ্টির আগে পুরো সেচ অপচয় হবে।`
          : `Weather/Soil flags ${driest.moisturePct}% moisture, while Irrigation warns ${tomorrowWx.rainChancePct}% rain makes full pumping wasteful.`,
        resolution: bn
          ? "ভারী সেচ বাদ দিন, নালা পরিষ্কার রাখুন এবং বৃষ্টির পর সার দিন।"
          : "Skip full irrigation, clear drainage paths, and hold urea until after showers.",
      });
    } else {
      const liters = Math.max(
        90,
        Math.round((45 - Math.min(40, driest.moisturePct)) * 10),
      );
      const waterCost = Math.round(liters * 0.5);
      actions.push({
        id: "ai-1",
        title: bn
          ? `${driest.name}-এ সেচ দিন · ${liters} লিটার`
          : `Water ${driest.name} · ${liters} liters`,
        detail: bn
          ? `${driest.crop}-এর জন্য সকাল ৯টার আগে হালকা সেচ দিন।`
          : `Morning irrigation before 9am for ${driest.crop}.`,
        why: bn
          ? `${driest.name} সবচেয়ে শুকনো (${driest.moisturePct}% আর্দ্রতা) এবং কাল বৃষ্টির সম্ভাবনা মাত্র ${tomorrowWx?.rainChancePct ?? 20}%।`
          : `${driest.name} is the driest plot (${driest.moisturePct}% moisture) and tomorrow's rain chance is only ${tomorrowWx?.rainChancePct ?? 20}%.`,
        costBdt: waterCost,
        expectedBenefit: bn
          ? "তাপের চাপ কমিয়ে ফলন রক্ষা করুন"
          : "Prevent heat stress and protect yield",
        category: "water",
        status: "pending",
      });
    }
  }

  const lowNitrogenField = [...state.fields].sort(
    (a, b) => a.nitrogen - b.nitrogen,
  )[0];
  if (lowNitrogenField) {
    if (rainyTomorrow) {
      actions.push({
        id: "ai-2",
        title: bn
          ? `বৃষ্টির পর পর্যন্ত ${lowNitrogenField.name}-এ ইউরিয়া বন্ধ রাখুন`
          : `Hold urea feed on ${lowNitrogenField.name} until after rain`,
        detail: bn
          ? "বৃষ্টি থামার ২৪ ঘণ্টা পর হালকা নাইট্রোজেন সার দিন।"
          : "Wait 24 hours after showers before applying light nitrogen.",
        why: bn
          ? `নাইট্রোজেন ${lowNitrogenField.nitrogen} ppm, কিন্তু ${tomorrowWx.rainChancePct}% বৃষ্টির আগে ইউরিয়া দিলে সার ধুয়ে যেতে পারে।`
          : `Nitrogen is ${lowNitrogenField.nitrogen} ppm, but spreading urea before ${tomorrowWx.rainChancePct}% rain risks runoff loss.`,
        costBdt: 0,
        expectedBenefit: bn
          ? `~৳${4 * ureaPrice} টাকার সার অপচয় রোধ`
          : `Avoid wasting ~৳${4 * ureaPrice} fertilizer`,
        category: "fertilizer",
        status: "pending",
      });
    } else {
      const kg = Math.max(2, Math.round(lowNitrogenField.areaAcres * 4));
      actions.push({
        id: "ai-2",
        title: bn
          ? `${lowNitrogenField.name}-এ ${kg} কেজি ইউরিয়া দিন`
          : `Apply ${kg} kg urea on ${lowNitrogenField.name}`,
        detail: bn
          ? "সকালের সেচ মাটিতে শোষানোর পর হালকা ইউরিয়া ছিটিয়ে দিন।"
          : "Light nitrogen top-dress after morning moisture settles.",
        why: bn
          ? `${lowNitrogenField.name}-এ নাইট্রোজেন ${lowNitrogenField.nitrogen} ppm; শুষ্ক আবহাওয়ায় সার শিকড়ে থাকবে।`
          : `${lowNitrogenField.name} nitrogen is ${lowNitrogenField.nitrogen} ppm; dry weather keeps nutrients in the root zone.`,
        costBdt: kg * ureaPrice,
        expectedBenefit: bn
          ? "আগামী ৫–৭ দিনে পাতার বৃদ্ধি বাড়াবে"
          : "Boost leaf growth over the next 5–7 days",
        category: "fertilizer",
        status: "pending",
      });
    }
  }

  if (topDisease) {
    actions.push({
      id: "ai-3",
      title: bn
        ? `${topDisease.name} রোগের লক্ষণ যাচাই করুন`
        : `Scout for ${topDisease.name}`,
      detail: bn
        ? "সকালে ক্ষেতের কিনারা ঘুরে পাতার দাগ বা শুকনো ভাব দেখুন।"
        : topDisease.advice,
      why: bn
        ? `বর্তমান ঝুঁকি ${topDisease.probabilityPct}% — আগে ধরা পড়লে স্প্রে খরচ বাঁচে।`
        : `Current risk is ${topDisease.probabilityPct}% (${topDisease.plainTalk}). Early border checks avoid costly sprays.`,
      costBdt: 0,
      expectedBenefit: bn
        ? "রোগ ছড়ানোর আগেই দ্রুত ব্যবস্থা নেওয়া যাবে"
        : "Catch symptoms early and lower outbreak risk",
      category: "pest",
      status: "pending",
    });
  }

  if (wettest && driest && wettest.id !== driest.id && wettest.moisturePct >= 45) {
    actions.push({
      id: "ai-4",
      title: bn
        ? `${wettest.name}-এ অতিরিক্ত সেচ বন্ধ রাখুন`
        : `Hold extra watering on ${wettest.name}`,
      detail: bn
        ? "আজ এই জমিতে পাম্প চালাবেন না; দুপুরে সেন্সর মান দেখে নিন।"
        : "Skip pump cycle today and check afternoon sensor reading.",
      why: bn
        ? `${wettest.name}-এ আগে থেকেই ${wettest.moisturePct}% আর্দ্রতা আছে — এতে পাম্প ও জ্বালানি খরচ বাঁচবে।`
        : `${wettest.name} is already healthy at ${wettest.moisturePct}% moisture — saving pump time and fuel.`,
      costBdt: 0,
      expectedBenefit: bn
        ? "~১২০ লিটার পানি ও পাম্প খরচ সাশ্রয়"
        : "Save ~120L water & pump cost",
      category: "monitor",
      status: "pending",
    });
    if (conflicts.length === 0) {
      conflicts.push({
        topic: bn
          ? `${state.fields.length}টি জমির মধ্যে সেচ বাজেট বণ্টন`
          : `Allocate limited pump budget across ${state.fields.length} plots`,
        positions: bn
          ? `${driest.name}-এ আর্দ্রতা কম (${driest.moisturePct}%), অথচ ${wettest.name}-এ ${wettest.moisturePct}% আর্দ্রতা রয়েছে।`
          : `${driest.name} needs immediate moisture (${driest.moisturePct}%) while ${wettest.name} sits at ${wettest.moisturePct}%.`,
        resolution: bn
          ? `সেচ ও সার ${driest.name}-এ কেন্দ্রীভূত করুন এবং ${wettest.name} স্থগিত রেখে খরচ বাঁচান।`
          : `Concentrate water and inputs on ${driest.name} and hold ${wettest.name} to maximize margin.`,
      });
    }
  }

  const outcomeHint =
    state.recentOutcomes.length > 0
      ? bn
        ? ` সাম্প্রতিক ${state.recentOutcomes.length}টি ফলাফল বিবেচনায় সমন্বয় করা হয়েছে।`
        : ` Adjusted using ${state.recentOutcomes.length} recent logged outcome(s).`
      : "";

  const summary = bn
    ? `${rainyTomorrow ? "আগামীকাল বৃষ্টির সম্ভাবনা বেশি — সেচ ও ইউরিয়া বাঁচান এবং নালা পরিষ্কার রাখুন।" : `শুকনো ${driest?.name ?? "অগ্রাধিকার জমিতে"} সকালের সেচ ও পুষ্টি দিন এবং আর্দ্র জমি স্থগিত রাখুন।`}${outcomeHint}`
    : `${rainyTomorrow ? "Rain window ahead — conserve pump/urea and clear drainage." : `Focus morning water and nutrients on ${driest?.name ?? "priority plots"} while holding steady plots.`}${outcomeHint}`;

  return {
    summary,
    specialists,
    conflicts,
    actions: actions.slice(0, 5),
    source: "fallback",
    locale,
  };
}

export async function generateDailyPlan(
  state: FieldState,
  locale: AgentLocale = "en",
): Promise<GeneratedPlanResult> {
  if (!isGeminiConfigured()) {
    return buildDeterministicPlan(state, undefined, locale);
  }

  const stateJson = compactStateJson(state);
  const roles: SpecialistRole[] = [
    "weather_soil",
    "pest_risk",
    "irrigation_inputs",
    "market_timing",
  ];

  const specialistResults = await Promise.all(
    roles.map((role) => runSpecialistAgent(role, stateJson, locale)),
  );
  const specialists = specialistResults.filter(
    (r): r is SpecialistReport => r !== null,
  );

  if (specialists.length < 2) {
    return buildDeterministicPlan(state, specialists, locale);
  }

  const coordinatorPrompt = `You are the Coordinator Agent for AgroMind (${state.farm.name}, ${state.farm.location}).
Four specialist agents analyzed the farm state and produced reports. Synthesize them into ONE conflict-resolved, ranked daily action plan for the farmer in plain, practical language.
Pay special attention to any past farmer outcomes in recentOutcomes so you avoid repeating actions rated "hurt".
${languageInstruction(locale)}

Farm state JSON:
${stateJson}

Specialist reports JSON:
${JSON.stringify(specialists)}

Respond with ONE JSON object matching this exact schema:
{
  "summary": "1-2 sentence plain-language summary of today's strategy",
  "conflicts": [
    {
      "topic": "Short conflict title",
      "positions": "How two specialist agents disagreed",
      "resolution": "How the coordinator resolved the tradeoff"
    }
  ],
  "actions": [
    {
      "id": "ai-1",
      "title": "Action title",
      "detail": "Clear step-by-step instruction",
      "why": "Plain-language rationale citing the field's numbers, weather, or prices",
      "costBdt": 90,
      "expectedBenefit": "Expected farm or financial benefit",
      "category": "water" | "fertilizer" | "pest" | "harvest" | "monitor",
      "status": "pending"
    }
  ]
}

Rules:
- Return 3 to 5 actions with unique IDs ("ai-1", "ai-2", ...).
- Always set "status" to "pending".
- "costBdt" must be a non-negative number in BDT.
- Reference the actual field names and numbers from the farm state.`;

  const rawCoordinator = await callGeminiJson<{
    summary?: unknown;
    conflicts?: unknown;
    actions?: unknown;
  }>(coordinatorPrompt);

  if (!rawCoordinator || !Array.isArray(rawCoordinator.actions)) {
    return buildDeterministicPlan(state, specialists, locale);
  }

  const normalizedActions = rawCoordinator.actions.map((item, idx) => {
    if (typeof item !== "object" || item === null) return item;
    const record = item as Record<string, unknown>;
    return {
      ...record,
      id:
        typeof record.id === "string" && record.id.trim()
          ? record.id.trim()
          : `ai-${idx + 1}`,
      status: "pending",
    };
  });

  const parsedActions = parsePlanActions(normalizedActions);
  if (!parsedActions || parsedActions.length === 0) {
    return buildDeterministicPlan(state, specialists, locale);
  }

  const defaultSummary =
    locale === "bn"
      ? "মাটি, আবহাওয়া ও বাজারের তথ্য বিশ্লেষণ করে আজকের এআই পরিকল্পনা তৈরি হয়েছে।"
      : "AI-coordinated daily plan generated from live field, soil, weather, and market signals.";

  const summary =
    typeof rawCoordinator.summary === "string" && rawCoordinator.summary.trim()
      ? rawCoordinator.summary.trim().slice(0, 600)
      : defaultSummary;

  return {
    summary,
    specialists,
    conflicts: sanitizeConflicts(rawCoordinator.conflicts),
    actions: parsedActions.slice(0, 5),
    source: "gemini",
    model: getGeminiModelName(),
    locale,
  };
}

export async function translatePlanPayload(input: {
  summary: string;
  specialists: SpecialistReport[];
  conflicts: ConflictResolution[];
  actions: PlanAction[];
  targetLocale: AgentLocale;
}): Promise<{
  summary: string;
  specialists: SpecialistReport[];
  conflicts: ConflictResolution[];
  actions: PlanAction[];
} | null> {
  if (!isGeminiConfigured()) return null;

  const targetLang =
    input.targetLocale === "bn"
      ? "natural, farmer-friendly Bangla (বাংলা)"
      : "clear, farmer-friendly English";

  const prompt = `Translate the following AgroMind daily farm plan JSON into ${targetLang}.
Keep all JSON property names, "id", "agent", "priority", "category", "status", and "costBdt" values completely unchanged.
Translate only the human-readable strings: "summary", "headline", "recommendation", "rationale", "topic", "positions", "resolution", "title", "detail", "why", and "expectedBenefit".

Input JSON:
${JSON.stringify({
  summary: input.summary,
  specialists: input.specialists,
  conflicts: input.conflicts,
  actions: input.actions,
})}

Respond with ONE JSON object with the exact same structure.`;

  const raw = await callGeminiJson<{
    summary?: unknown;
    specialists?: unknown;
    conflicts?: unknown;
    actions?: unknown;
  }>(prompt);

  if (!raw || !Array.isArray(raw.actions)) return null;
  const rawActions: unknown[] = raw.actions;
  const rawById = new Map<string, Record<string, unknown>>();
  for (const item of rawActions) {
    if (typeof item === "object" && item !== null && "id" in item && typeof item.id === "string") {
      rawById.set(item.id, item as Record<string, unknown>);
    }
  }

  const mergedActions = input.actions.map((orig, idx) => {
    const byId = rawById.get(orig.id);
    const candidate = byId ?? rawActions[idx];
    if (typeof candidate !== "object" || candidate === null) return orig;
    const rec = candidate as Record<string, unknown>;
    return {
      ...orig,
      title:
        typeof rec.title === "string" && rec.title.trim()
          ? rec.title.trim().slice(0, 280)
          : orig.title,
      detail:
        typeof rec.detail === "string" && rec.detail.trim()
          ? rec.detail.trim().slice(0, 1900)
          : orig.detail,
      why:
        typeof rec.why === "string" && rec.why.trim()
          ? rec.why.trim().slice(0, 1900)
          : orig.why,
      expectedBenefit:
        typeof rec.expectedBenefit === "string" && rec.expectedBenefit.trim()
          ? rec.expectedBenefit.trim().slice(0, 480)
          : orig.expectedBenefit,
    };
  });

  const validatedActions = parsePlanActions(mergedActions);
  if (!validatedActions) return null;

  const rawSpecialists = Array.isArray(raw.specialists)
    ? (raw.specialists as unknown[])
    : [];
  const rawSpecByAgent = new Map<string, unknown>();
  for (const item of rawSpecialists) {
    if (
      typeof item === "object" &&
      item !== null &&
      "agent" in item &&
      typeof item.agent === "string"
    ) {
      rawSpecByAgent.set(item.agent, item);
    }
  }

  const specialists = input.specialists.map((orig, idx) => {
    const candidate = rawSpecByAgent.get(orig.agent) ?? rawSpecialists[idx];
    const sanitized = sanitizeSpecialistReport(orig.agent, candidate);
    return sanitized
      ? { ...sanitized, priority: orig.priority }
      : orig;
  });

  const conflicts =
    Array.isArray(raw.conflicts) && raw.conflicts.length > 0
      ? sanitizeConflicts(raw.conflicts)
      : input.conflicts;

  const summary =
    typeof raw.summary === "string" && raw.summary.trim()
      ? raw.summary.trim().slice(0, 600)
      : input.summary;

  return {
    summary,
    specialists,
    conflicts,
    actions: validatedActions,
  };
}
