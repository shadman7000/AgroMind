import { apiRequest } from "@/lib/apiClient";
import type {
  AgentLocale,
  DiseaseAnalysisMeta,
  WhatIfAiAnalysis,
} from "@/lib/agents/types";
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
  diseaseMeta?: DiseaseAnalysisMeta;
  marketPrices: MarketPrice[];
  todayJobs: TodayJob[];
  todayPlan: { actions: PlanAction[] };
  weatherForecast: WeatherDay[];
  weatherStations: WeatherStation[];
};

export type WeatherData = {
  location?: string;
  latitude?: number;
  longitude?: number;
  diseaseRisks: DiseaseRisk[];
  diseaseMeta?: DiseaseAnalysisMeta;
  monthlyOutlook: MonthlyOutlook[];
  weatherForecast: WeatherDay[];
  weatherStations: WeatherStation[];
};

export type LocationSearchResult = {
  name: string;
  fullName: string;
  latitude: number;
  longitude: number;
};

export type FieldSoilData = {
  fieldId: string;
  fieldName: string;
  latest: SoilReading | null;
  history: SoilReading[];
};

export type FarmSummary = Farm & {
  plotCount: number;
};

export type FarmsResponse = {
  activeFarmId: string;
  farms: FarmSummary[];
};

export function getFarms() {
  return apiRequest<FarmsResponse>("/api/farms", {
    cache: "no-store",
  });
}

export function createFarm(input: {
  name: string;
  location: string;
  latitude: number;
  longitude: number;
  crop?: string;
}) {
  return apiRequest<{ farm: Farm; activeFarmId: string }>("/api/farms", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function activateFarm(id: string) {
  return apiRequest<Farm>(`/api/farms/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify({ active: true }),
  });
}

export function deleteFarm(id: string) {
  return apiRequest<{ success: true; activeFarmId: string }>(
    `/api/farms/${encodeURIComponent(id)}`,
    { method: "DELETE" },
  );
}

export function getFarm(id: string) {
  return apiRequest<Farm>(`/api/farms/${encodeURIComponent(id)}`, {
    cache: "no-store",
  });
}

export function updateFarmLocation(
  id: string,
  input: { location: string; latitude: number; longitude: number },
) {
  return apiRequest<Farm>(`/api/farms/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
}

export function searchLocations(query: string) {
  return apiRequest<{ results: LocationSearchResult[] }>(
    `/api/locations/search?q=${encodeURIComponent(query)}`,
    { cache: "no-store" },
  );
}

export function reverseGeocodeLocation(latitude: number, longitude: number) {
  return apiRequest<LocationSearchResult>(
    `/api/locations/reverse?lat=${encodeURIComponent(String(latitude))}&lon=${encodeURIComponent(String(longitude))}`,
    { cache: "no-store" },
  );
}

export function getFarmFields(id: string) {
  return apiRequest<FieldPlot[]>(
    `/api/farms/${encodeURIComponent(id)}/fields`,
    { cache: "no-store" },
  );
}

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
export type CostingInput = {
  acres: number;
  expectedYieldKgPerAcre: number;
  expectedPricePerKg: number;
  waterCostBdt: number;
  fertilizerCostBdt: number;
  laborCostBdt: number;
  otherCostBdt?: number;
};

export type CostingEstimate = {
  acres: number;
  totalYieldKg: number;
  revenueBdt: number;
  totalCostBdt: number;
  estimatedProfitBdt: number;
  breakdown: {
    waterCostBdt: number;
    fertilizerCostBdt: number;
    laborCostBdt: number;
    otherCostBdt: number;
  };
};

export function getToday(locale: AgentLocale = "en") {
  return apiRequest<TodayData>(
    `/api/today?locale=${encodeURIComponent(locale)}`,
    { cache: "no-store" },
  );
}

export function getSoil() {
  return apiRequest<SoilReading[]>("/api/soil");
}

export function getFieldSoil(id: string) {
  return apiRequest<FieldSoilData>(
    `/api/fields/${encodeURIComponent(id)}/soil`,
    { cache: "no-store" },
  );
}

export function getWeather(locale: AgentLocale = "en") {
  return apiRequest<WeatherData>(
    `/api/weather?locale=${encodeURIComponent(locale)}`,
    { cache: "no-store" },
  );
}

export function analyzeWeatherDiseases(locale: AgentLocale) {
  return apiRequest<{
    diseaseRisks: DiseaseRisk[];
    diseaseMeta: DiseaseAnalysisMeta;
  }>("/api/weather/disease-analyze", {
    method: "POST",
    body: JSON.stringify({ locale }),
  });
}

export function getCosting() {
  return apiRequest<MarketPrice[]>("/api/market/prices");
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

export function analyzeWhatIf(controls: WhatIfControls, locale: AgentLocale) {
  return apiRequest<{ analysis: WhatIfAiAnalysis }>("/api/what-if/analyze", {
    method: "POST",
    body: JSON.stringify({ controls, locale }),
  });
}
export function postCostingEstimate(input: CostingInput) {
  return apiRequest<CostingEstimate>("/api/costing/estimate", {
    method: "POST",
    body: JSON.stringify(input),
  });
}
