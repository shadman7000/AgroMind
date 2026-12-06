import { apiRequest } from "@/lib/apiClient";
import type {
  DiseaseRisk,
  Farm,
  FieldPlot,
  MarketPrice,
  MonthlyOutlook,
  PlanAction,
  SoilReading,
  TodayJob,
  WeatherDay,
  WeatherStation,
  WhatIfControls,
} from "@/mocks/types";

export type TodayData = {
  farm: Farm;
  fields: FieldPlot[];
  recentTempHistory: number[];
  diseaseRisks: DiseaseRisk[];
  marketPrices: MarketPrice[];
  todayJobs: TodayJob[];
  todayPlan: { actions: PlanAction[] };
  weatherForecast: WeatherDay[];
  weatherStations: WeatherStation[];
};

export type WeatherData = {
  diseaseRisks: DiseaseRisk[];
  monthlyOutlook: MonthlyOutlook[];
  weatherForecast: WeatherDay[];
  weatherStations: WeatherStation[];
};

export type WhatIfResult = {
  rainy: boolean;
  wateringLiters: number;
  fertilizerKg: number;
  waterCost: number;
  laborCost: number;
  expectedProfitBdt: number;
  diseaseRiskPct: number;
  planSummary: string;
  riskNote: string;
  actions: PlanAction[];
};

export type WhatIfData = {
  controls: WhatIfControls;
  result: WhatIfResult;
};

export function getToday() {
  return apiRequest<TodayData>("/api/today");
}

export function getSoil() {
  return apiRequest<SoilReading[]>("/api/soil");
}

export function getWeather() {
  return apiRequest<WeatherData>("/api/weather");
}

export function getCosting() {
  return apiRequest<MarketPrice[]>("/api/costing");
}

export function getWhatIf() {
  return apiRequest<WhatIfData>("/api/what-if");
}

export function postWhatIf(controls: WhatIfControls) {
  return apiRequest<WhatIfData>("/api/what-if", {
    method: "POST",
    body: JSON.stringify({ controls }),
  });
}
