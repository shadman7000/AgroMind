"use client";

import { useMemo, useRef, useState } from "react";
import { motion } from "framer-motion";
import { ApiPageState } from "@/components/ApiPageState";
import { PageEnter } from "@/components/PageEnter";
import { Sparkline } from "@/components/Sparkline";
import { useLocale } from "@/i18n/LocaleProvider";
import {
  getCosting,
  postCostingEstimate,
  type CostingEstimate,
} from "@/lib/api";

import { useApiResource } from "@/lib/useApiResource";

const cropKey: Record<string, string> = {
  "Boro rice": "crop.boro",
  "Leafy greens": "crop.greens",
  "Urea fertilizer": "crop.urea",
};
const unitKey: Record<string, string> = {
  "per maund": "unit.maund",
  "per kg": "unit.kg",
};
const marketKey: Record<string, string> = {
  "Savar local": "market.savar",
  "Input shop": "market.shop",
};

export default function CostingPage() {
  const { t } = useLocale();
  const { data: marketPrices, loading, error, retry } = useApiResource(getCosting);
  const [acres, setAcres] = useState(1);
  const [yieldKg, setYieldKg] = useState(120);
  const [pricePerKg, setPricePerKg] = useState(42);
  const [waterCost, setWaterCost] = useState(90);
  const [fertCost, setFertCost] = useState(112);
  const [laborCost, setLaborCost] = useState(250);
  const [otherCost, setOtherCost] = useState(0);
  const [estimate, setEstimate] = useState<CostingEstimate | null>(null);
  const [estimateLoading, setEstimateLoading] = useState(false);
  const [estimateError, setEstimateError] = useState("");
  const estimateRequestId = useRef(0);

  const profit = useMemo(() => {
    const revenue = acres * yieldKg * pricePerKg;
    const costs = waterCost + fertCost + laborCost + otherCost;
    return revenue - costs;
  }, [acres, yieldKg, pricePerKg, waterCost, fertCost, laborCost, otherCost]);

  function updateInput(setter: (value: number) => void, value: number) {
    estimateRequestId.current += 1;
    setter(value);
    setEstimate(null);
    setEstimateError("");
    setEstimateLoading(false);
  }

  async function calculateEstimate() {
    if (
      !Number.isFinite(acres) ||
      !Number.isFinite(yieldKg) ||
      !Number.isFinite(pricePerKg) ||
      !Number.isFinite(waterCost) ||
      !Number.isFinite(fertCost) ||
      !Number.isFinite(laborCost) ||
      !Number.isFinite(otherCost) ||
      acres <= 0 ||
      yieldKg <= 0 ||
      pricePerKg < 0 ||
      waterCost < 0 ||
      fertCost < 0 ||
      laborCost < 0 ||
      otherCost < 0
    ) {
      setEstimate(null);
      setEstimateError(t("costing.invalidInput"));
      return;
    }

    const requestId = ++estimateRequestId.current;
    setEstimateLoading(true);
    setEstimateError("");

    try {
      const result = await postCostingEstimate({
        acres,
        expectedYieldKgPerAcre: yieldKg,
        expectedPricePerKg: pricePerKg,
        waterCostBdt: waterCost,
        fertilizerCostBdt: fertCost,
        laborCostBdt: laborCost,
        otherCostBdt: otherCost,
      });

      if (estimateRequestId.current === requestId) {
        setEstimate(result);
      }
    } catch {
      if (estimateRequestId.current === requestId) {
        setEstimateError(t("costing.estimateError"));
      }
    } finally {
      if (estimateRequestId.current === requestId) {
        setEstimateLoading(false);
      }
    }
  }

  const fields = [
    { label: t("costing.acres"), value: acres, setter: setAcres, min: 0.1, step: 0.1 },
    { label: t("costing.yield"), value: yieldKg, setter: setYieldKg, min: 1 },
    { label: t("costing.priceKg"), value: pricePerKg, setter: setPricePerKg, min: 0 },
    { label: t("costing.water"), value: waterCost, setter: setWaterCost, min: 0 },
    { label: t("costing.fert"), value: fertCost, setter: setFertCost, min: 0 },
    { label: t("costing.labor"), value: laborCost, setter: setLaborCost, min: 0 },
    { label: t("costing.other"), value: otherCost, setter: setOtherCost, min: 0 },
  ];

  if (loading || error || !marketPrices) {
    return (
      <ApiPageState
        loading={loading}
        loadingText={t("api.loading")}
        errorText={t("api.error")}
        retryText={t("api.retry")}
        onRetry={retry}
      />
    );
  }

  return (
    <PageEnter>
      <section className="space-y-8">
        <div className="space-y-3">
          <p className="text-sm font-semibold uppercase tracking-[0.14em] text-[var(--soil)]">
            {t("costing.eyebrow")}
          </p>
          <h1 className="display text-3xl text-[var(--leaf-deep)] sm:text-4xl">{t("costing.title")}</h1>
          <p className="max-w-2xl text-[var(--muted)]">{t("costing.blurb")}</p>
        </div>

        <div className="grid gap-3 sm:gap-4 md:grid-cols-3">
          {marketPrices.map((item) => (
            <article key={item.crop} className="panel space-y-2 p-3.5 sm:p-5">
              <p className="text-xs font-bold uppercase tracking-wide text-[var(--soil)]">
                {t(marketKey[item.market] ?? "market.savar")}
              </p>
              <h2 className="display text-2xl text-[var(--ink)]">
                {t(cropKey[item.crop] ?? item.crop)}
              </h2>
              <p className="text-lg font-bold text-[var(--leaf-deep)]">
                ৳{item.priceBdt}{" "}
                <span className="text-sm font-semibold text-[var(--muted)]">
                  {t(unitKey[item.unit] ?? "unit.kg")}
                </span>
              </p>
              <p
                className={`text-sm font-semibold ${
                  item.changePct >= 0 ? "text-[var(--ok)]" : "text-[var(--danger)]"
                }`}
              >
                {item.changePct >= 0 ? "+" : ""}
                {item.changePct}% {t("costing.vsWeek")}
              </p>
              <Sparkline
                values={item.priceHistory}
                tone={item.changePct >= 0 ? "leaf" : "warn"}
                label={t(cropKey[item.crop] ?? item.crop)}
              />
            </article>
          ))}
        </div>

        <div className="panel space-y-4 p-3.5 sm:space-y-6 sm:p-6">
          <h2 className="display text-2xl text-[var(--ink)]">{t("costing.calculator")}</h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {fields.map((field) => (
              <label key={field.label} className="space-y-2 text-sm font-semibold text-[var(--ink)]">
                <span>{field.label}</span>
                <input
                  type="number"
                  min={field.min}
                  step={field.step}
                  className="w-full rounded-none border border-[rgba(22,21,20,0.18)] bg-[rgba(243,239,230,0.95)] px-3 py-2.5 font-bold outline-none focus:border-[var(--leaf)]"
                  value={field.value}
                  onChange={(e) => updateInput(field.setter, Number(e.target.value) || 0)}
                />
              </label>
            ))}
          </div>

          <motion.div
            key={profit}
            initial={{ opacity: 0.4, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            className="rounded-none bg-[rgba(35,79,50,0.1)] px-5 py-4"
          >
            <p className="text-xs font-bold uppercase tracking-wide text-[var(--leaf-deep)]">
              {t("costing.estimated")}
            </p>
            <p className="display mt-1 text-4xl text-[var(--leaf-deep)]">
              ৳{(estimate?.estimatedProfitBdt ?? profit).toLocaleString()}
            </p>
            <p className="mt-2 text-sm text-[var(--muted)]">
              {t("costing.revenueCosts", {
                rev: (estimate?.revenueBdt ?? acres * yieldKg * pricePerKg).toLocaleString(),
                costs: (
                  estimate?.totalCostBdt ?? waterCost + fertCost + laborCost + otherCost
                ).toLocaleString(),
              })}
            </p>
            <button
              type="button"
              onClick={calculateEstimate}
              disabled={estimateLoading}
              className="btn btn-primary mt-4 disabled:opacity-50"
            >
              {estimateLoading ? t("costing.calculating") : t("costing.calculate")}
            </button>

            {estimateError && (
              <p role="alert" className="mt-2 text-sm text-[var(--danger)]">
                {estimateError}
              </p>
            )}
          </motion.div>
        </div>
      </section>
    </PageEnter>
  );
}
