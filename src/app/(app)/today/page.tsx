"use client";

import Link from "next/link";
import { useCallback, useEffect, type ReactNode } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { JobCard } from "@/components/JobCard";
import { ApiPageState } from "@/components/ApiPageState";
import { PageEnter } from "@/components/PageEnter";
import { SoilGauge } from "@/components/SoilGauge";
import { Sparkline } from "@/components/Sparkline";
import {
  CoinMark,
  DropMark,
  LeafMark,
  WeatherMark,
} from "@/components/icons/WeatherMark";
import { useLocale } from "@/i18n/LocaleProvider";
import { getToday } from "@/lib/api";
import { LOCATION_CHANGE_EVENT } from "@/lib/locations";
import { staggerContainer, staggerItem } from "@/lib/motion";
import { useApiResource } from "@/lib/useApiResource";
import { fields as defaultFields } from "@/mocks";
import type { FieldPlot } from "@/mocks/types";

const weatherDayKey = ["wx.today", "wx.tomorrow", "wx.dayAfter", "wx.wed"] as const;
const weatherSummaryKey = [
  "wx.today.summary",
  "wx.tomorrow.summary",
  "wx.dayAfter.summary",
  "wx.wed.summary",
] as const;
const cropKey: Record<string, string> = {
  "Boro rice": "crop.boro",
  "Leafy greens": "crop.greens",
  "Urea fertilizer": "crop.urea",
};
const unitKey: Record<string, string> = {
  "per maund": "unit.maund",
  "per kg": "unit.kg",
};

function GlanceCard({
  href,
  eyebrow,
  title,
  value,
  note,
  tone = "default",
  icon,
  series,
  seriesLabel,
  sparkTone = "leaf",
}: {
  href: string;
  eyebrow: string;
  title: string;
  value: string;
  note: string;
  tone?: "default" | "warn" | "ok";
  icon: ReactNode;
  series?: number[];
  seriesLabel?: string;
  sparkTone?: "leaf" | "warn" | "straw" | "soil";
}) {
  const valueColor =
    tone === "warn"
      ? "text-[var(--warn)]"
      : tone === "ok"
        ? "text-[var(--ok)]"
        : "text-[var(--ink)]";

  return (
    <motion.div variants={staggerItem}>
      <Link
        href={href}
        className="panel block h-full p-3.5 transition hover:-translate-y-0.5 hover:border-[rgba(35,79,50,0.28)] sm:p-5"
      >
        <div className="flex items-start justify-between gap-3">
          <p className="text-xs font-bold uppercase tracking-wide text-[var(--soil)]">{eyebrow}</p>
          {icon}
        </div>
        <p className="mt-2 text-sm font-semibold text-[var(--muted)]">{title}</p>
        <p className={`display mt-2 text-3xl ${valueColor}`}>{value}</p>
        {series && series.length > 1 ? (
          <div className="mt-3">
            <Sparkline values={series} tone={sparkTone} label={seriesLabel ?? title} />
          </div>
        ) : null}
        <p className="mt-2 text-sm leading-relaxed text-[var(--muted)]">{note}</p>
      </Link>
    </motion.div>
  );
}

export default function TodayPage() {
  const { t, locale } = useLocale();
  const reduce = useReducedMotion();
  const loadToday = useCallback(() => getToday(locale), [locale]);
  const { data, loading, error, retry } = useApiResource(loadToday);

  useEffect(() => {
    const onLocationChange = () => retry();
    window.addEventListener(LOCATION_CHANGE_EVENT, onLocationChange);
    return () => window.removeEventListener(LOCATION_CHANGE_EVENT, onLocationChange);
  }, [retry]);

  if (loading || error || !data) {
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

  const {
    diseaseRisks,
    farm,
    fields,
    marketPrices,
    recentTempHistory,
    todayJobs,
    todayPlan,
    weatherForecast,
    weatherStations,
  } = data;
  const tOrFallback = (key: string, fallback: string) => {
    const translated = t(key);
    return translated === key ? fallback : translated;
  };
  const fieldName = (field: FieldPlot) => {
    const def = defaultFields.find((d) => d.id === field.id);
    return def && field.name !== def.name
      ? field.name
      : tOrFallback(`field.${field.id}.name`, field.name);
  };
  const fieldCrop = (field: FieldPlot) => {
    const def = defaultFields.find((d) => d.id === field.id);
    return def && field.crop !== def.crop
      ? field.crop
      : tOrFallback(`field.${field.id}.crop`, field.crop);
  };
  const fieldStatus = (field: FieldPlot) => {
    const def = defaultFields.find((d) => d.id === field.id);
    return def && field.statusNote !== def.statusNote
      ? field.statusNote
      : tOrFallback(`field.${field.id}.status`, field.statusNote);
  };

  const todayWeather = weatherForecast[0];
  const driest = [...fields].sort((a, b) => a.moisturePct - b.moisturePct)[0];
  const highRisks = diseaseRisks.filter((risk) => risk.probabilityPct >= 70);
  const topRisk = [...diseaseRisks].sort(
    (a, b) => b.probabilityPct - a.probabilityPct,
  )[0];
  const greens = marketPrices.find((m) => m.crop === "Leafy greens") ?? marketPrices[0];
  const nearestStation = weatherStations[0];
  const highJobs = todayJobs.filter((j) => j.priority === "high").length;
  const planCost = todayPlan.actions.reduce((sum, a) => sum + a.costBdt, 0);
  const firstJob = todayJobs[0];
  const firstJobTitle = firstJob
    ? tOrFallback(`job.${firstJob.id}.title`, firstJob.title)
    : "";

  return (
    <PageEnter>
      <section className="space-y-8">
        <div className="panel overflow-hidden">
          <div className="field-plot h-24 w-full sm:h-28" aria-hidden />
          <div className="space-y-4 p-4 sm:space-y-5 sm:p-8">
            <div className="flex flex-col gap-4 sm:gap-5 lg:flex-row lg:items-end lg:justify-between">
              <div className="max-w-2xl space-y-2 sm:space-y-3">
                <div className="flex flex-wrap items-center gap-2.5">
                  <p className="text-sm font-semibold uppercase tracking-[0.14em] text-[var(--soil)]">
                    {t("today.briefing", { farm: farm.name })}
                  </p>
                  <span className="border border-[var(--ink)] bg-[var(--parchment)] px-2 py-0.5 font-[family-name:var(--font-mono)] text-xs font-semibold text-[var(--leaf-deep)]">
                    ⌖ {farm.location}
                  </span>
                </div>
                <h1 className="display text-2xl text-[var(--ink)] sm:text-5xl">
                  {t("today.jobsHeadline", { count: todayJobs.length })}
                  <span className="text-[var(--muted)]">
                    {" "}
                    {t("today.startWith", { task: firstJobTitle })}
                  </span>
                </h1>
                <p className="text-base leading-relaxed text-[var(--muted)]">{t("farm.greeting")}</p>
              </div>
              <div className="flex flex-wrap gap-3">
                <Link href="/plan" className="btn btn-primary">
                  {t("today.reviewPlan")}
                </Link>
                <Link href="/what-if" className="btn btn-secondary">
                  {t("today.whatIfRain")}
                </Link>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div className="rounded-none bg-[rgba(35,79,50,0.08)] px-4 py-3">
                <p className="text-xs font-bold uppercase tracking-wide text-[var(--ink)]">
                  {t("today.highPriority")}
                </p>
                <p className="display mt-1 text-2xl text-[var(--ink)]">{highJobs}</p>
              </div>
              <div className="rounded-none bg-[rgba(35,79,50,0.08)] px-4 py-3">
                <p className="text-xs font-bold uppercase tracking-wide text-[var(--ink)]">
                  {t("today.planCost")}
                </p>
                <p className="display mt-1 text-2xl text-[var(--ink)]">৳{planCost}</p>
              </div>
              <div className="rounded-none bg-[rgba(35,79,50,0.08)] px-4 py-3">
                <p className="text-xs font-bold uppercase tracking-wide text-[var(--ink)]">
                  {t("today.nearestStation")}
                </p>
                <p className="display mt-1 text-2xl text-[var(--ink)]">{nearestStation.tempC}°</p>
                <p className="text-xs text-[var(--muted)]">
                  {nearestStation.id === "st-savar" &&
                  nearestStation.name !== "Savar Agro Station (demo)"
                    ? nearestStation.name
                    : t(`station.${nearestStation.id}.name`)}
                </p>
              </div>
            </div>
          </div>
        </div>

        {highRisks.length > 0 ? (
          <div
            role="alert"
            className="panel border-2 border-[var(--warn)] bg-[rgba(200,62,43,0.08)] p-4 sm:p-6"
          >
            <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="bg-[var(--warn)] px-2 py-0.5 font-[family-name:var(--font-mono)] text-xs font-bold uppercase tracking-wider text-white">
                    {t("today.diseaseAlert.eyebrow")}
                  </span>
                  <span className="font-[family-name:var(--font-mono)] text-xs font-semibold text-[var(--warn)]">
                    ⌖ {farm.name} · {farm.location}
                  </span>
                </div>
                <h2 className="display text-xl text-[var(--ink)] sm:text-2xl">
                  {t("today.diseaseAlert.title", { farm: farm.name })}
                </h2>
                <div className="space-y-1.5">
                  {highRisks.map((risk) => (
                    <div key={risk.name} className="text-sm leading-relaxed text-[var(--ink)]">
                      <span className="font-bold text-[var(--warn)]">
                        {risk.name} ({risk.probabilityPct}%)
                      </span>
                      {risk.affectedCrops?.length ? (
                        <span className="ml-2 font-[family-name:var(--font-mono)] text-xs text-[var(--muted)]">
                          [{risk.affectedCrops.join(", ")}]
                        </span>
                      ) : null}
                      {" — "}
                      <span>{risk.plainTalk}</span>{" "}
                      <span className="font-semibold text-[var(--leaf-deep)]">
                        {risk.advice}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
              <Link
                href="/weather#disease-watch"
                className="btn btn-primary shrink-0 self-start lg:self-center"
              >
                {t("today.diseaseAlert.cta")}
              </Link>
            </div>
          </div>
        ) : null}

        <div>
          <div className="mb-4 flex items-end justify-between gap-3">
            <h2 className="display text-2xl text-[var(--ink)]">{t("today.atAGlance")}</h2>
            <p className="text-sm text-[var(--muted)]">{t("today.tapCards")}</p>
          </div>
          <motion.div
            className="grid gap-3 sm:grid-cols-2 sm:gap-4 xl:grid-cols-4"
            variants={staggerContainer}
            initial={reduce ? false : "initial"}
            animate="animate"
          >
            <GlanceCard
              href="/weather"
              eyebrow={t("today.weather")}
              title={t(weatherDayKey[0])}
              value={`${todayWeather.tempC}°`}
              note={t("today.rainNote", {
                pct: todayWeather.rainChancePct,
                summary: t(weatherSummaryKey[0]),
              })}
              icon={
                <WeatherMark
                  rainChancePct={todayWeather.rainChancePct}
                  humidityPct={todayWeather.humidityPct}
                  size={40}
                />
              }
              series={recentTempHistory}
              seriesLabel={t("today.tempHistory")}
              sparkTone="straw"
            />
            {driest ? (
              <GlanceCard
                href="/field"
                eyebrow={t("today.driest")}
                title={fieldName(driest)}
                value={`${driest.moisturePct}%`}
                note={`${fieldStatus(driest)} · ${t("today.moistureTrend")}`}
                tone={driest.moisturePct < 35 ? "warn" : "ok"}
                icon={<DropMark />}
                series={driest.moistureHistory}
                seriesLabel={fieldName(driest)}
                sparkTone={driest.moisturePct < 35 ? "warn" : "leaf"}
              />
            ) : null}
            {topRisk ? (
              <GlanceCard
                href="/weather#disease-watch"
                eyebrow={t("today.plantRisk")}
                title={topRisk.name}
                value={`${topRisk.probabilityPct}%`}
                note={topRisk.plainTalk}
                tone={topRisk.probabilityPct >= 70 ? "warn" : "ok"}
                icon={<LeafMark />}
                series={topRisk.probabilityHistory}
                seriesLabel={topRisk.name}
                sparkTone={topRisk.probabilityPct >= 70 ? "warn" : "leaf"}
              />
            ) : null}
            <GlanceCard
              href="/costing"
              eyebrow={t("today.market")}
              title={t(cropKey[greens.crop] ?? "crop.greens")}
              value={`৳${greens.priceBdt}`}
              note={`${greens.changePct >= 0 ? "+" : ""}${greens.changePct}% ${t("today.weekChange")} · ${t(unitKey[greens.unit] ?? "unit.kg")}`}
              tone={greens.changePct >= 0 ? "ok" : "warn"}
              icon={<CoinMark />}
              series={greens.priceHistory}
              seriesLabel={t(cropKey[greens.crop] ?? "crop.greens")}
              sparkTone={greens.changePct >= 0 ? "leaf" : "warn"}
            />
          </motion.div>
        </div>

        <div className="grid gap-6 lg:grid-cols-[1.15fr_0.85fr]">
          <div className="panel space-y-3 p-3.5 sm:space-y-4 sm:p-6">
            <div className="flex items-center justify-between gap-3">
              <h2 className="display text-xl text-[var(--ink)] sm:text-2xl">{t("today.plotsNow")}</h2>
              <Link href="/field" className="text-sm font-semibold text-[var(--ink)]">
                {t("today.openField")}
              </Link>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              {fields.map((field) => (
                <div
                  key={field.id}
                  className="rounded-none border border-[rgba(22,21,20,0.12)] bg-[rgba(243,239,230,0.7)] p-4"
                >
                  <p className="font-bold text-[var(--ink)]">{fieldName(field)}</p>
                  <p className="mt-1 text-xs text-[var(--muted)]">
                    {fieldCrop(field)}
                  </p>
                  <p className="mt-3 text-sm font-semibold text-[var(--soil-deep)]">
                    {fieldStatus(field)}
                  </p>
                  <div className="mt-3">
                    <SoilGauge
                      label={t("common.moisture")}
                      value={field.moisturePct}
                      suffix="%"
                    />
                  </div>
                  <div className="mt-3">
                    <Sparkline
                      values={field.moistureHistory}
                      tone={field.moisturePct < 35 ? "warn" : "leaf"}
                      label={fieldName(field)}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="panel space-y-3 p-3.5 sm:space-y-4 sm:p-6">
            <div className="flex items-center justify-between gap-3">
              <h2 className="display text-xl text-[var(--ink)] sm:text-2xl">{t("today.planPeek")}</h2>
              <Link href="/plan" className="text-sm font-semibold text-[var(--ink)]">
                {t("today.fullPlan")}
              </Link>
            </div>
            <p className="text-sm leading-relaxed text-[var(--muted)]">
              {t("plan.summary.base")}
            </p>
            <ul className="space-y-3">
              {todayPlan.actions.slice(0, 3).map((action) => (
                <li
                  key={action.id}
                  className="rounded-none bg-[rgba(35,79,50,0.07)] px-4 py-3"
                >
                  <p className="font-bold text-[var(--ink)]">
                    {tOrFallback(`plan.${action.id}.title`, action.title)}
                  </p>
                  <p className="mt-1 line-clamp-2 text-xs text-[var(--muted)]">
                    {tOrFallback(`plan.${action.id}.why`, action.why)}
                  </p>
                </li>
              ))}
            </ul>
            <Link href="/soil" className="btn btn-secondary w-full sm:w-auto">
              {t("today.checkSoil")}
            </Link>
          </div>
        </div>

        <div className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="display text-2xl text-[var(--ink)]">{t("today.jobList")}</h2>
              <p className="mt-1 font-[family-name:var(--font-mono)] text-xs text-[var(--muted)]">
                ⌖ {farm.name} · {farm.location}
              </p>
            </div>
            <p className="text-sm text-[var(--muted)]">
              {t("today.tasksQueued", { count: todayJobs.length })}
            </p>
          </div>
          <motion.div
            className="grid gap-3 sm:gap-4"
            variants={staggerContainer}
            initial={reduce ? false : "initial"}
            animate="animate"
          >
            {todayJobs.map((job) => (
              <JobCard key={job.id} job={job} />
            ))}
          </motion.div>
        </div>
      </section>
    </PageEnter>
  );
}
