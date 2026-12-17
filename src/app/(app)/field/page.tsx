"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ApiPageState } from "@/components/ApiPageState";
import { PageEnter } from "@/components/PageEnter";
import { FieldEditor } from "@/components/FieldEditor";
import { FieldMap, type PlotRect } from "@/components/FieldMap";
import { SoilGauge } from "@/components/SoilGauge";
import { DropMark } from "@/components/icons/WeatherMark";
import { useLocale } from "@/i18n/LocaleProvider";
import { ApiError } from "@/lib/apiClient";
import { LOCATION_CHANGE_EVENT } from "@/lib/locations";
import {
  createEmptyField,
  createField,
  deleteField as deleteFieldRequest,
  loadFields,
  resetFields,
  saveField,
} from "@/lib/fieldStore";
import type { FieldPlot } from "@/mocks/types";
import { useApiResource } from "@/lib/useApiResource";

export default function FieldPage() {
  const { t } = useLocale();
  const resource = useApiResource(loadFields);
  const plots = resource.data ?? [];
  const setPlots = resource.setData;
  const [selectedId, setSelectedId] = useState("field-b");
  const [mutationError, setMutationError] = useState<unknown | null>(null);
  const [pendingSave, setPendingSave] = useState<FieldPlot | null>(null);

  const { retry } = resource;

  useEffect(() => {
    const onLocationChange = () => {
      setPendingSave(null);
      retry();
    };
    window.addEventListener(LOCATION_CHANGE_EVENT, onLocationChange);
    return () => window.removeEventListener(LOCATION_CHANGE_EVENT, onLocationChange);
  }, [retry]);

  useEffect(() => {
    if (!pendingSave) return;

    const fieldToSave = pendingSave;
    const timeout = window.setTimeout(() => {
      saveField(fieldToSave)
        .then(() => {
          setPendingSave((current) => (current === fieldToSave ? null : current));
        })
        .catch((error: unknown) => {
          setMutationError(error);
        });
    }, 400);

    return () => window.clearTimeout(timeout);
  }, [pendingSave]);

  const focus = plots.find((f) => f.id === selectedId) ?? plots[0];
  const thirsty = focus ? focus.moisturePct < 35 : false;
  const canAdd = plots.length < 7;
  const canDelete = plots.length > 1;
  const mutationErrorText =
    mutationError instanceof ApiError &&
    (mutationError.status === 400 || mutationError.status === 409)
      ? mutationError.message
      : t("field.apiError");

  function updateFocus(next: FieldPlot) {
    setMutationError(null);
    setPendingSave(next);
    setPlots(plots.map((field) => (field.id === next.id ? next : field)));
  }

  function updateGeometry(id: string, rect: PlotRect) {
    const target = plots.find((field) => field.id === id);
    if (!target) return;
    updateFocus({ ...target, ...rect });
  }

  async function addField() {
    if (!canAdd) return;
    const created = createEmptyField(plots.length);
    setPendingSave(null);
    try {
      await createField(created);
      setPlots([...plots, created]);
      setSelectedId(created.id);
      setMutationError(null);
    } catch (error) {
      setMutationError(error);
    }
  }

  async function deleteField() {
    if (!focus || !canDelete) return;
    if (!window.confirm(t("field.deleteConfirm", { name: focus.name }))) return;
    setPendingSave(null);
    try {
      await deleteFieldRequest(focus.id);
      const remaining = plots.filter((f) => f.id !== focus.id);
      setPlots(remaining);
      setSelectedId(remaining[0]?.id ?? "");
      setMutationError(null);
    } catch (error) {
      setMutationError(error);
    }
  }

  async function resetDemo() {
    if (!window.confirm(t("field.resetConfirm"))) return;
    setPendingSave(null);
    try {
      const fresh = await resetFields();
      setPlots(fresh);
      setSelectedId(fresh.find((f) => f.id === "field-b")?.id ?? fresh[0]?.id ?? "");
      setMutationError(null);
    } catch (error) {
      setMutationError(error);
    }
  }

  if (resource.loading || resource.error || !resource.data || !focus) {
    return (
      <ApiPageState
        loading={resource.loading}
        loadingText={t("api.loading")}
        errorText={t("api.error")}
        retryText={t("api.retry")}
        onRetry={resource.retry}
      />
    );
  }

  return (
    <PageEnter>
      <section className="space-y-8">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="space-y-3">
            <p className="text-sm font-semibold uppercase tracking-[0.14em] text-[var(--soil)]">
              {t("field.eyebrow")}
            </p>
            <h1 className="display text-3xl text-[var(--leaf-deep)] sm:text-4xl">
              {t("field.title")}
            </h1>
            <p className="max-w-2xl text-[var(--muted)]">{t("field.blurb")}</p>
          </div>
          {mutationError ? (
            <div className="space-y-2">
              <p role="alert" className="text-sm text-[var(--danger)]">
                {mutationErrorText}
              </p>
              <button type="button" className="btn btn-secondary" onClick={resource.retry}>
                {t("api.retry")}
              </button>
            </div>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn btn-primary" onClick={addField} disabled={!canAdd}>
              {t("field.add")}
            </button>
            <button type="button" className="btn btn-secondary" onClick={resetDemo}>
              {t("field.reset")}
            </button>
          </div>
        </div>

        <div className="grid gap-6 lg:grid-cols-[1.15fr_0.85fr]">
          <div className="panel p-3.5 sm:p-6">
            <div className="mb-4 flex items-center justify-between gap-3">
              <h2 className="display text-2xl text-[var(--ink)]">{t("field.mapTitle")}</h2>
              <Link href="/soil" className="text-sm font-semibold text-[var(--leaf-deep)]">
                {t("field.openSoil")}
              </Link>
            </div>
            <FieldMap
              fields={plots}
              selectedId={focus.id}
              onSelect={setSelectedId}
              onUpdateGeometry={updateGeometry}
            />
            {!canAdd ? (
              <p className="mt-3 text-xs text-[var(--muted)]">{t("field.addLimit")}</p>
            ) : null}
          </div>

          <div className="space-y-4">
            <div className="panel space-y-4 p-3.5 sm:space-y-5 sm:p-6">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-bold uppercase tracking-wide text-[var(--soil)]">
                    {t("field.focus")}
                  </p>
                  <h2 className="display mt-1 text-2xl text-[var(--ink)]">{focus.name}</h2>
                  <p className="mt-1 text-sm text-[var(--muted)]">{focus.statusNote}</p>
                  <p className="mt-2 text-xs font-semibold text-[var(--soil-deep)]">
                    {focus.crop} · {focus.areaAcres} {t("common.acres")}
                  </p>
                </div>
                <DropMark />
              </div>
              <SoilGauge
                label={t("common.moisture")}
                value={focus.moisturePct}
                suffix="%"
                hint={thirsty ? t("field.hintThirsty") : t("field.hintMoistureOk")}
              />
              <SoilGauge
                label={t("common.nitrogen")}
                value={focus.nitrogen}
                max={50}
                suffix=" ppm"
                hint={t("field.hintN")}
              />
              <SoilGauge
                label={t("common.phosphorus")}
                value={focus.phosphorus}
                max={40}
                suffix=" ppm"
                hint={t("field.hintP")}
              />
              <SoilGauge
                label={t("common.potassium")}
                value={focus.potassium}
                max={40}
                suffix=" ppm"
                hint={t("field.hintK")}
              />
              <SoilGauge
                label={t("common.ph")}
                value={focus.ph}
                max={14}
                hint={t("field.hintPh")}
              />
            </div>

            <FieldEditor
              field={focus}
              onChange={updateFocus}
              onDelete={deleteField}
              canDelete={canDelete}
            />
          </div>
        </div>
      </section>
    </PageEnter>
  );
}
