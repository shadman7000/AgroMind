"use client";

import { ApiPageState } from "@/components/ApiPageState";
import { PageEnter } from "@/components/PageEnter";
import { useLocale } from "@/i18n/LocaleProvider";
import { getSoil } from "@/lib/api";
import { useApiResource } from "@/lib/useApiResource";
import { fields as defaultFields } from "@/mocks";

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

        <div className="grid gap-3 sm:gap-4">
          {soilHistory.map((row) => (
            <article key={row.id} className="panel space-y-3 p-3.5 sm:space-y-4 sm:p-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="display text-2xl text-[var(--ink)]">
                    {displayFieldName(row.fieldId, row.fieldName)}
                  </h2>
                  <p className="mt-1 text-sm text-[var(--muted)]">
                    {t("soil.readingFrom", { date: row.date })}
                  </p>
                </div>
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
            </article>
          ))}
        </div>
      </section>
    </PageEnter>
  );
}
