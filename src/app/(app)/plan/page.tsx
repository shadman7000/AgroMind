"use client";

import { useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import { ApiPageState } from "@/components/ApiPageState";
import { PageEnter } from "@/components/PageEnter";
import { PlanActionCard } from "@/components/PlanActionCard";
import { useLocale } from "@/i18n/LocaleProvider";
import { softSpring } from "@/lib/motion";
import { loadPlan, resetPlan, savePlan } from "@/lib/planStore";
import type { PlanAction } from "@/mocks/types";
import { useApiResource } from "@/lib/useApiResource";

export default function PlanPage() {
  const { t } = useLocale();
  const resource = useApiResource(loadPlan);
  const actions = resource.data ?? [];
  const [saving, setSaving] = useState(false);
  const [mutationError, setMutationError] = useState(false);

  const accepted = actions.filter((a) => a.status === "accepted").length;
  const rejected = actions.filter((a) => a.status === "rejected").length;

  async function persistActions(next: PlanAction[]) {
    setSaving(true);
    try {
      await savePlan(next);
      resource.setData(next);
      setMutationError(false);
    } catch {
      setMutationError(true);
    } finally {
      setSaving(false);
    }
  }

  function setStatus(id: string, status: PlanAction["status"]) {
    const next = actions.map((action) => (action.id === id ? { ...action, status } : action));
    void persistActions(next);
  }

  function regenerate() {
    setSaving(true);
    void resetPlan()
      .then((resetActions) => {
        resource.setData(resetActions);
        setMutationError(false);
      })
      .catch(() => setMutationError(true))
      .finally(() => setSaving(false));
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

  return (
    <PageEnter>
      <section className="space-y-8">
        <div className="space-y-3">
          <p className="text-sm font-semibold uppercase tracking-[0.14em] text-[var(--soil)]">
            {t("plan.eyebrow")}
          </p>
          <h1 className="display text-3xl text-[var(--leaf-deep)] sm:text-4xl">{t("plan.title")}</h1>
          <p className="max-w-2xl text-[var(--muted)]">{t("plan.blurb")}</p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <motion.button
            type="button"
            className="btn btn-primary"
            disabled={saving}
            whileTap={{ scale: 0.98 }}
            onClick={regenerate}
          >
            {t("plan.refresh")}
          </motion.button>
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
          <p className="text-xs font-bold uppercase tracking-wide text-[var(--soil)]">
            {t("plan.summary")}
          </p>
          <p className="text-base leading-relaxed text-[var(--ink)]">{t("plan.summary.base")}</p>
          <div className="flex flex-wrap gap-4 text-sm font-semibold">
            <span className="text-[var(--ok)]">{t("plan.accepted", { n: accepted })}</span>
            <span className="text-[var(--danger)]">{t("plan.rejected", { n: rejected })}</span>
            <span className="text-[var(--muted)]">
              {t("plan.pending", {
                n: actions.filter((a) => a.status === "pending").length,
              })}
            </span>
          </div>
        </motion.div>

        <AnimatePresence mode="popLayout">
          <motion.div layout className="grid gap-3 sm:gap-4" transition={softSpring}>
            {actions.map((action) => (
              <PlanActionCard
                key={action.id}
                action={action}
                disabled={saving}
                onAccept={() => setStatus(action.id, "accepted")}
                onReject={() => setStatus(action.id, "rejected")}
              />
            ))}
          </motion.div>
        </AnimatePresence>
      </section>
    </PageEnter>
  );
}
