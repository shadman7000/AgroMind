"use client";

import { useEffect, useState } from "react";
import { ApiPageState } from "@/components/ApiPageState";
import { PageEnter } from "@/components/PageEnter";
import { useLocale } from "@/i18n/LocaleProvider";
import { getSoil } from "@/lib/api";
import { DEFAULT_LOCATION, LOCATION_CHANGE_EVENT } from "@/lib/locations";
import { useApiResource } from "@/lib/useApiResource";
import { fields as defaultFields } from "@/mocks";
import type { SoilReading } from "@/mocks/types";

function Nutrient({
  name,
  value,
  unit,
  hint,
}: {
  name: string;
  value: number | string;
  unit?: string;
  hint: string;
}) {
  return (
    <div className="rounded-none bg-[rgba(35,79,50,0.07)] px-3 py-3">
      <p className="text-xs font-bold text-[var(--leaf-deep)]">{name}</p>
      <p className="mt-1 text-lg font-bold text-[var(--ink)]">
        {value}
        {unit ? <span className="text-sm font-semibold text-[var(--muted)]"> {unit}</span> : null}
      </p>
      <p className="mt-1 text-xs text-[var(--muted)]">{hint}</p>
    </div>
  );
}

export default function SoilPage() {
  const { t } = useLocale();
  const { data: soilHistory, loading, error, retry } = useApiResource(getSoil);
  const [expandedFields, setExpandedFields] = useState<Record<string, boolean>>({});
  const [locationFilter, setLocationFilter] = useState("all");
  const [sortBy, setSortBy] = useState<"date" | "location">("date");

  useEffect(() => {
    const onLocationChange = () => retry();
    window.addEventListener(LOCATION_CHANGE_EVENT, onLocationChange);
    return () => window.removeEventListener(LOCATION_CHANGE_EVENT, onLocationChange);
  }, [retry]);

  if (loading || error || !soilHistory) {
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

  if (soilHistory.length === 0) {
    return (
      <PageEnter>
        <section className="space-y-3">
          <p className="text-sm font-semibold uppercase tracking-[0.14em] text-[var(--soil)]">
            {t("soil.eyebrow")}
          </p>
          <h1 className="display text-3xl text-[var(--leaf-deep)] sm:text-4xl">
            {t("soil.title")}
          </h1>
          <p className="text-[var(--muted)]">{t("soil.empty")}</p>
        </section>
      </PageEnter>
    );
  }

  const translationOrFallback = (key: string, fallback: string) => {
    const translated = t(key);
    return translated === key ? fallback : translated;
  };

  const displayFieldName = (fieldId: string, fieldName: string) => {
    const defaultField = defaultFields.find((d) => d.id === fieldId);
    if (defaultField && fieldName !== defaultField.name) {
      return fieldName;
    }
    return translationOrFallback(`field.${fieldId}.name`, fieldName);
  };

  const groupedByField: { latest: SoilReading; history: SoilReading[] }[] = [];
  const groupIndex = new Map<string, number>();
  for (const reading of soilHistory) {
    const existingIdx = groupIndex.get(reading.fieldId);
    if (existingIdx === undefined) {
      groupIndex.set(reading.fieldId, groupedByField.length);
      groupedByField.push({ latest: reading, history: [] });
    } else {
      groupedByField[existingIdx].history.push(reading);
    }
  }

  const availableLocations = Array.from(
    new Set(
      groupedByField.map(
        ({ latest }) => latest.locationName ?? DEFAULT_LOCATION.name,
      ),
    ),
  ).sort((a, b) => a.localeCompare(b));

  const visibleGroups = groupedByField
    .filter(({ latest }) => {
      if (locationFilter === "all") return true;
      return (latest.locationName ?? DEFAULT_LOCATION.name) === locationFilter;
    })
    .sort((a, b) => {
      if (sortBy === "location") {
        const locA = a.latest.locationName ?? DEFAULT_LOCATION.name;
        const locB = b.latest.locationName ?? DEFAULT_LOCATION.name;
        const cmp = locA.localeCompare(locB);
        if (cmp !== 0) return cmp;
      }
      return b.latest.date.localeCompare(a.latest.date);
    });

  return (
    <PageEnter>
      <section className="space-y-8">
        <div className="space-y-3">
          <p className="text-sm font-semibold uppercase tracking-[0.14em] text-[var(--soil)]">
            {t("soil.eyebrow")}
          </p>
          <h1 className="display text-3xl text-[var(--leaf-deep)] sm:text-4xl">{t("soil.title")}</h1>
          <p className="max-w-2xl text-[var(--muted)]">{t("soil.blurb")}</p>
        </div>

        <div className="flex flex-wrap items-center gap-3 border border-[var(--ink)] bg-[var(--parchment)] p-3">
          <label className="flex items-center gap-2 text-xs font-semibold text-[var(--ink)]">
            <span>{t("soil.filterLocation")}</span>
            <select
              value={locationFilter}
              onChange={(e) => setLocationFilter(e.target.value)}
              className="border border-[var(--ink)] bg-[var(--newsprint)] px-2.5 py-1.5 text-xs font-bold outline-none"
            >
              <option value="all">{t("soil.allLocations")}</option>
              {availableLocations.map((loc) => (
                <option key={loc} value={loc}>
                  {loc}
                </option>
              ))}
            </select>
          </label>

          <label className="flex items-center gap-2 text-xs font-semibold text-[var(--ink)]">
            <span>{t("soil.sortBy")}</span>
            <select
              value={sortBy}
              onChange={(e) =>
                setSortBy(e.target.value === "location" ? "location" : "date")
              }
              className="border border-[var(--ink)] bg-[var(--newsprint)] px-2.5 py-1.5 text-xs font-bold outline-none"
            >
              <option value="date">{t("soil.sortDate")}</option>
              <option value="location">{t("soil.sortLocation")}</option>
            </select>
          </label>
        </div>

        <div className="grid gap-3 sm:gap-4">
          {visibleGroups.map(({ latest: row, history }) => {
            const expanded = Boolean(expandedFields[row.fieldId]);
            const locLabel = row.locationName ?? DEFAULT_LOCATION.name;
            return (
              <article key={row.fieldId} className="panel space-y-3 p-3.5 sm:space-y-4 sm:p-6">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="display text-2xl text-[var(--ink)]">
                        {displayFieldName(row.fieldId, row.fieldName)}
                      </h2>
                      <span className="border border-[var(--ink)] bg-[var(--parchment)] px-2 py-0.5 font-[family-name:var(--font-mono)] text-[10px] font-bold uppercase tracking-wider text-[var(--leaf-deep)]">
                        ⌖ {locLabel}
                      </span>
                    </div>
                    <p className="mt-1 text-sm text-[var(--muted)]">
                      {t("soil.readingFrom", { date: row.date })}
                    </p>
                  </div>
                  {history.length > 0 ? (
                    <button
                      type="button"
                      className="btn btn-secondary text-xs"
                      onClick={() =>
                        setExpandedFields((prev) => ({
                          ...prev,
                          [row.fieldId]: !prev[row.fieldId],
                        }))
                      }
                    >
                      {expanded
                        ? t("soil.hidePastReadings")
                        : t("soil.pastReadings", { n: history.length })}
                    </button>
                  ) : null}
                </div>

                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  <Nutrient
                    name={t("common.nitrogen")}
                    value={row.nitrogen}
                    unit="ppm"
                    hint={t("soil.hintN")}
                  />
                  <Nutrient
                    name={t("common.phosphorus")}
                    value={row.phosphorus}
                    unit="ppm"
                    hint={t("soil.hintP")}
                  />
                  <Nutrient
                    name={t("common.potassium")}
                    value={row.potassium}
                    unit="ppm"
                    hint={t("soil.hintK")}
                  />
                  <Nutrient
                    name={t("soil.moisture")}
                    value={row.moisturePct}
                    unit="%"
                    hint={t("soil.hintMoisture")}
                  />
                  <Nutrient name={t("common.ph")} value={row.ph} hint={t("soil.hintPh")} />
                </div>

                <p className="text-sm leading-relaxed text-[var(--muted)]">
                  {translationOrFallback(`soil.${row.id}.note`, row.note)}
                </p>

                {expanded && history.length > 0 ? (
                  <div className="space-y-2 border-t border-[rgba(22,21,20,0.12)] pt-3">
                    {history.map((past) => (
                      <div
                        key={past.id}
                        className="border border-[rgba(22,21,20,0.12)] bg-[var(--parchment)] px-3 py-2 text-xs"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 font-semibold text-[var(--ink)]">
                          <span>{t("soil.readingFrom", { date: past.date })}</span>
                          <span>
                            N {past.nitrogen} · P {past.phosphorus} · K {past.potassium} ppm ·{" "}
                            {past.moisturePct}% · pH {past.ph}
                          </span>
                        </div>
                        <p className="mt-1 text-[var(--muted)]">
                          {translationOrFallback(`soil.${past.id}.note`, past.note)}
                        </p>
                      </div>
                    ))}
                  </div>
                ) : null}
              </article>
            );
          })}
        </div>
      </section>
    </PageEnter>
  );
}
