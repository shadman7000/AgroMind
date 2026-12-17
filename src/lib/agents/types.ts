import type {
  DiseaseRisk,
  Farm,
  FieldPlot,
  MarketPrice,
  PlanAction,
  SoilReading,
  WeatherDay,
  WeatherStation,
} from "@/mocks/types";

export type AgentLocale = "en" | "bn";

export type SpecialistRole =
  | "weather_soil"
  | "pest_risk"
  | "irrigation_inputs"
  | "market_timing";

export type SpecialistReport = {
  agent: SpecialistRole;
  headline: string;
  recommendation: string;
  rationale: string;
  priority: "high" | "medium" | "low";
};

export type ConflictResolution = {
  topic: string;
  positions: string;
  resolution: string;
};

export type OutcomeRating = "helped" | "neutral" | "hurt";

export type DecisionOutcome = {
  id: string;
  actionId: string;
  actionTitle: string;
  rating: OutcomeRating;
  note: string;
  createdAt: string;
};

export type AuditEntry = {
  id: string;
  eventType: "plan_generated" | "action_status_changed" | "outcome_logged";
  payload: Record<string, unknown>;
  createdAt: string;
};

export type FieldState = {
  farm: Farm;
  fields: FieldPlot[];
  soilReadings: SoilReading[];
  weatherForecast: WeatherDay[];
  weatherStations: WeatherStation[];
  diseaseRisks: DiseaseRisk[];
  marketPrices: MarketPrice[];
  recentOutcomes: DecisionOutcome[];
};

export type ChatMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  source: "user" | "gemini" | "fallback";
  createdAt: string;
};

export type GeneratedPlanResult = {
  summary: string;
  specialists: SpecialistReport[];
  conflicts: ConflictResolution[];
  actions: PlanAction[];
  source: "gemini" | "fallback";
  model?: string;
  locale: AgentLocale;
};

export type DiseaseAnalysisMeta = {
  summary: string;
  source: "gemini" | "fallback";
  model: string | null;
  analyzedAt: string;
  locale: AgentLocale;
  cached?: boolean;
  highRiskCount: number;
};

export type DiseaseAnalysisResult = {
  risks: DiseaseRisk[];
  meta: DiseaseAnalysisMeta;
};

export type WhatIfAiAction = {
  title: string;
  detail: string;
  priority: "high" | "medium" | "low";
};

export type WhatIfAiAnalysis = {
  headline: string;
  summary: string;
  opportunities: string[];
  risks: string[];
  recommendedActions: WhatIfAiAction[];
  source: "gemini" | "fallback";
  model: string | null;
  locale: AgentLocale;
  farmName: string;
  farmLocation: string;
  analyzedAt: string;
  cached?: boolean;
};
