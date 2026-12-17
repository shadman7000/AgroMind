"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import { ApiPageState } from "@/components/ApiPageState";
import { PageEnter } from "@/components/PageEnter";
import { PlanActionCard } from "@/components/PlanActionCard";
import { useLocale } from "@/i18n/LocaleProvider";
import type { OutcomeRating } from "@/lib/agents/types";
import { getFarms } from "@/lib/api";
import { LOCATION_CHANGE_EVENT } from "@/lib/locations";
import { softSpring } from "@/lib/motion";
import {
  generatePlan,
  loadPlan,
  loadPlanAudit,
  logPlanOutcome,
  resetPlan,
  translatePlan,
  updatePlanAction,
  type PlanAuditResponse,
} from "@/lib/planStore";
import type { PlanAction } from "@/mocks/types";
import { useApiResource } from "@/lib/useApiResource";

export default function PlanPage() {
  const { t, locale } = useLocale();
  const loadAll = useCallback(async () => {
    const [actions, auditData, farmsData] = await Promise.all([
      loadPlan(),
      loadPlanAudit().catch(
        (): PlanAuditResponse => ({
          latestGeneration: null,
          audit: [],
          outcomes: [],
        }),
      ),
      getFarms().catch(() => null),
    ]);
    const activeFarm =
      farmsData?.farms.find((f) => f.id === farmsData.activeFarmId) ??
      farmsData?.farms[0] ??
      null;
    return { actions, auditData, activeFarm };
  }, []);

  const resource = useApiResource(loadAll);
  const { setData, retry } = resource;
  const actions = resource.data?.actions ?? [];
  const auditData = resource.data?.auditData;
  const activeFarm = resource.data?.activeFarm ?? null;
  const latestGeneration = auditData?.latestGeneration ?? null;
  const [saving, setSaving] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [translating, setTranslating] = useState(false);
  const [translateError, setTranslateError] = useState(false);
  const [mutationError, setMutationError] = useState(false);
  const [showSpecialists, setShowSpecialists] = useState(false);
  const lastTranslatedAttempt = useRef<string | null>(null);
  const translatingRef = useRef(false);

  const runTranslate = useCallback(
    async (targetLocale: "en" | "bn") => {
      if (translatingRef.current) return;
      translatingRef.current = true;
      setTranslating(true);
      setTranslateError(false);

      try {
        const res = await translatePlan(targetLocale);
        if (res.translated) {
          setData((prev) =>
            prev
              ? {
                  ...prev,
                  actions: res.actions,
                  auditData: {
                    ...prev.auditData,
                    latestGeneration: res.latestGeneration,
                  },
                }
              : prev,
          );
        }
      } catch {
        setTranslateError(true);
        lastTranslatedAttempt.current = null;
      } finally {
        translatingRef.current = false;
        setTranslating(false);
      }
    },
    [setData],
  );

  useEffect(() => {
    if (!latestGeneration || generating || translatingRef.current) {
      return;
    }
    const genLocale = latestGeneration.locale ?? "en";
    if (genLocale === locale) {
      return;
    }
    const attemptKey = `${latestGeneration.createdAt ?? "cur"}-${locale}`;
    if (lastTranslatedAttempt.current === attemptKey) return;
    lastTranslatedAttempt.current = attemptKey;

    void Promise.resolve().then(() => runTranslate(locale));
  }, [
    generating,
    latestGeneration,
    locale,
    runTranslate,
  ]);

  useEffect(() => {
    const handleLocationChange = () => {
      retry();
    };
    window.addEventListener(LOCATION_CHANGE_EVENT, handleLocationChange);
    return () => {
      window.removeEventListener(LOCATION_CHANGE_EVENT, handleLocationChange);
    };
  }, [retry]);

  const accepted = actions.filter((a) => a.status === "accepted").length;
  const rejected = actions.filter((a) => a.status === "rejected").length;

  async function refreshAudit() {
    try {
      const nextAudit = await loadPlanAudit();
      if (resource.data) {
        resource.setData({ ...resource.data, auditData: nextAudit });
      }
    } catch {
      // Audit refresh is non-fatal after a successful mutation.
    }
  }

  async function setStatus(id: string, status: PlanAction["status"]) {
    setSaving(true);
    try {
      const response = await updatePlanAction(id, status);
      if (resource.data) {
        resource.setData({ ...resource.data, actions: response.actions });
      }
      setMutationError(false);
      void refreshAudit();
    } catch {
      setMutationError(true);
    } finally {
      setSaving(false);
    }
  }

  async function handleGenerate() {
    setGenerating(true);
    setMutationError(false);
    try {
      const result = await generatePlan(locale);
      const nextAudit = await loadPlanAudit().catch(
        (): PlanAuditResponse => ({
          latestGeneration: {
            summary: result.summary,
            conflicts: result.conflicts,
            specialists: result.specialists,
            source: result.source,
            model: result.model,
            locale: result.locale,
          },
          audit: auditData?.audit ?? [],
          outcomes: auditData?.outcomes ?? [],
        }),
      );
      resource.setData((prev) => ({
        actions: result.actions,
        auditData: nextAudit,
        activeFarm: prev?.activeFarm ?? null,
      }));
      setShowSpecialists(true);
    } catch {
      setMutationError(true);
    } finally {
      setGenerating(false);
    }
  }

  function handleResetDemo() {
    setSaving(true);
    void resetPlan()
      .then((resetActions) => {
        if (resource.data) {
          resource.setData({ ...resource.data, actions: resetActions });
        }
        setMutationError(false);
      })
      .catch(() => setMutationError(true))
      .finally(() => setSaving(false));
  }

  async function handleLogOutcome(
    action: PlanAction,
    rating: OutcomeRating,
    note: string,
  ) {
    try {
      await logPlanOutcome({
        actionId: action.id,
        actionTitle: action.title,
        rating,
        note,
      });
      await refreshAudit();
      setMutationError(false);
    } catch {
      setMutationError(true);
    }
  }

  if (resource.loading || resource.error || !resource.data) {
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

  const outcomesByActionId = new Map(
    (auditData?.outcomes ?? []).map((o) => [o.actionId, o]),
  );

  function describeAuditEvent(entry: NonNullable<typeof auditData>["audit"][number]) {
    if (entry.eventType === "plan_generated") {
      const src =
        entry.payload.source === "gemini"
          ? t("plan.source.gemini")
          : t("plan.source.fallback");
      return t("plan.audit.planGenerated", { source: src });
    }
    if (entry.eventType === "outcome_logged") {
      const rating =
        typeof entry.payload.rating === "string"
          ? t(`plan.outcome.${entry.payload.rating}`)
          : "";
      const title =
        typeof entry.payload.actionTitle === "string"
          ? entry.payload.actionTitle
          : "";
      return t("plan.audit.outcomeLogged", { title, rating });
    }
    const status =
      typeof entry.payload.status === "string"
        ? t(`common.${entry.payload.status}`)
        : "";
    const title =
      typeof entry.payload.actionTitle === "string"
        ? entry.payload.actionTitle
        : "";
    return t("plan.audit.actionUpdated", { title, status });
  }

  return (
    <PageEnter>
      <section className="space-y-8">
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-3">
            <p className="text-sm font-semibold uppercase tracking-[0.14em] text-[var(--soil)]">
              {t("plan.eyebrow")}
            </p>
            {activeFarm ? (
              <span className="border border-[var(--ink)] bg-[var(--parchment)] px-2.5 py-0.5 font-[family-name:var(--font-mono)] text-xs font-semibold text-[var(--leaf-deep)]">
                ⌖ {activeFarm.name} · {activeFarm.location}
              </span>
            ) : null}
          </div>
          <h1 className="display text-3xl text-[var(--leaf-deep)] sm:text-4xl">{t("plan.title")}</h1>
          <p className="max-w-2xl text-[var(--muted)]">{t("plan.blurb")}</p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <motion.button
            type="button"
            className="btn btn-primary"
            disabled={saving || generating}
            whileTap={{ scale: 0.98 }}
            onClick={() => void handleGenerate()}
          >
            {generating ? t("plan.generating") : t("plan.generate")}
          </motion.button>
          <button
            type="button"
            className="btn btn-secondary"
            disabled={saving || generating}
            onClick={handleResetDemo}
          >
            {t("plan.resetDemo")}
          </button>
          <Link href="/what-if" className="btn btn-secondary">
            {t("plan.tryWhatIf")}
          </Link>
        </div>
        {mutationError ? (
          <div className="space-y-2">
            <p role="alert" className="text-sm text-[var(--danger)]">
              {t("plan.apiError")}
            </p>
            <button type="button" className="btn btn-secondary" onClick={resource.retry}>
              {t("api.retry")}
            </button>
          </div>
        ) : null}

        <motion.div layout className="panel space-y-3 p-3.5 sm:p-6" transition={softSpring}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-bold uppercase tracking-wide text-[var(--soil)]">
              {t("plan.summary")}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              {translating ? (
                <span className="animate-pulse font-[family-name:var(--font-mono)] text-[10px] font-semibold uppercase tracking-wider text-[var(--muted)]">
                  {t("plan.translating")}
                </span>
              ) : translateError ? (
                <button
                  type="button"
                  onClick={() => void runTranslate(locale)}
                  className="border border-[var(--vermilion)] px-2 py-0.5 font-[family-name:var(--font-mono)] text-[10px] font-bold uppercase tracking-wider text-[var(--vermilion)]"
                >
                  {t("api.retry")}
                </button>
              ) : null}
              {latestGeneration ? (
                <span className="border border-[var(--ink)] bg-[var(--parchment)] px-2.5 py-0.5 font-[family-name:var(--font-mono)] text-[10px] font-bold uppercase tracking-wider text-[var(--leaf-deep)]">
                  {latestGeneration.source === "gemini"
                    ? t("plan.source.gemini")
                    : t("plan.source.fallback")}
                </span>
              ) : null}
            </div>
          </div>
          <p className="text-base leading-relaxed text-[var(--ink)]">
            {latestGeneration?.summary || t("plan.summary.base")}
          </p>
          <div className="flex flex-wrap gap-4 text-sm font-semibold">
            <span className="text-[var(--ok)]">{t("plan.accepted", { n: accepted })}</span>
            <span className="text-[var(--danger)]">{t("plan.rejected", { n: rejected })}</span>
            <span className="text-[var(--muted)]">
              {t("plan.pending", {
                n: actions.filter((a) => a.status === "pending").length,
              })}
            </span>
          </div>

          {latestGeneration &&
          (latestGeneration.specialists.length > 0 ||
            latestGeneration.conflicts.length > 0) ? (
            <div className="pt-2">
              <button
                type="button"
                className="text-xs font-bold uppercase tracking-wide text-[var(--leaf-deep)] underline"
                onClick={() => setShowSpecialists((prev) => !prev)}
              >
                {t("plan.specialistsTitle")} ({latestGeneration.specialists.length})
              </button>

              {showSpecialists ? (
                <div className="mt-3 space-y-4 border-t border-[rgba(22,21,20,0.12)] pt-4">
                  <div className="grid gap-3 md:grid-cols-2">
                    {latestGeneration.specialists.map((report) => (
                      <div
                        key={report.agent}
                        className="border border-[rgba(22,21,20,0.16)] bg-[var(--parchment)] p-3"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <p className="mono-label text-[var(--leaf-deep)]">
                            {t(`plan.agent.${report.agent}`)}
                          </p>
                          <span className="text-[10px] font-bold uppercase text-[var(--soil)]">
                            {t(`common.priority.${report.priority}`)}
                          </span>
                        </div>
                        <p className="mt-1 font-bold text-[var(--ink)]">{report.headline}</p>
                        <p className="mt-1 text-sm text-[var(--ink)]">{report.recommendation}</p>
                        <p className="mt-1 text-xs text-[var(--muted)]">{report.rationale}</p>
                      </div>
                    ))}
                  </div>

                  {latestGeneration.conflicts.length > 0 ? (
                    <div className="space-y-2">
                      <p className="mono-label text-[var(--vermilion)]">
                        {t("plan.conflictsTitle")}
                      </p>
                      {latestGeneration.conflicts.map((conflict, idx) => (
                        <div
                          key={`${conflict.topic}-${idx}`}
                          className="border border-[var(--vermilion)] bg-[rgba(200,62,43,0.05)] p-3 text-sm"
                        >
                          <p className="font-bold text-[var(--ink)]">{conflict.topic}</p>
                          <p className="mt-1 text-[var(--muted)]">{conflict.positions}</p>
                          <p className="mt-1 font-semibold text-[var(--leaf-deep)]">
                            {t("plan.conflictResolution")}: {conflict.resolution}
                          </p>
                        </div>
                      ))}
                    </div>
                  ) : null}
                </div>
              ) : null}
            </div>
          ) : null}
        </motion.div>

        <AnimatePresence mode="popLayout">
          <motion.div layout className="grid gap-3 sm:gap-4" transition={softSpring}>
            {actions.map((action) => (
              <PlanActionCard
                key={action.id}
                action={action}
                disabled={saving || generating}
                loggedOutcome={outcomesByActionId.get(action.id) ?? null}
                onAccept={() => void setStatus(action.id, "accepted")}
                onReject={() => void setStatus(action.id, "rejected")}
                onUndo={() => void setStatus(action.id, "pending")}
                onLogOutcome={(rating, note) => handleLogOutcome(action, rating, note)}
              />
            ))}
          </motion.div>
        </AnimatePresence>

        <div className="panel space-y-3 p-3.5 sm:p-6">
          <h2 className="display text-xl text-[var(--ink)]">{t("plan.auditTitle")}</h2>
          {auditData && auditData.audit.length > 0 ? (
            <ul className="space-y-2 text-sm">
              {auditData.audit.slice(0, 8).map((entry) => (
                <li
                  key={entry.id}
                  className="flex flex-wrap items-center justify-between gap-2 border-b border-[rgba(22,21,20,0.08)] pb-2 last:border-b-0 last:pb-0"
                >
                  <span className="text-[var(--ink)]">{describeAuditEvent(entry)}</span>
                  <span className="font-[family-name:var(--font-mono)] text-xs text-[var(--muted)]">
                    {new Date(entry.createdAt).toLocaleString()}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-[var(--muted)]">{t("plan.auditEmpty")}</p>
          )}
        </div>
      </section>
    </PageEnter>
  );
}
