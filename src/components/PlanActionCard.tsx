"use client";

import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { useLocale } from "@/i18n/LocaleProvider";
import type { DecisionOutcome, OutcomeRating } from "@/lib/agents/types";
import { softSpring } from "@/lib/motion";
import type { JobStatus, PlanAction } from "@/mocks/types";

export function PlanActionCard({
  action,
  onAccept,
  onReject,
  onUndo,
  onLogOutcome,
  loggedOutcome,
  disabled = false,
}: {
  action: PlanAction;
  onAccept: () => void;
  onReject: () => void;
  onUndo?: () => void;
  onLogOutcome?: (rating: OutcomeRating, note: string) => Promise<void>;
  loggedOutcome?: DecisionOutcome | null;
  disabled?: boolean;
}) {
  const { t } = useLocale();
  const [outcomeOpen, setOutcomeOpen] = useState(false);
  const [rating, setRating] = useState<OutcomeRating>("helped");
  const [note, setNote] = useState("");
  const [savingOutcome, setSavingOutcome] = useState(false);

  const tOrFallback = (key: string, fallback: string) => {
    const translated = t(key);
    return translated === key ? fallback : translated;
  };

  const statusStyles: Record<JobStatus, string> = {
    pending: "",
    accepted: "!border-[var(--leaf)] bg-[rgba(35,79,50,0.06)]",
    rejected: "!border-[var(--vermilion)] bg-[rgba(200,62,43,0.05)]",
  };

  async function submitOutcome() {
    if (!onLogOutcome) return;
    setSavingOutcome(true);
    try {
      await onLogOutcome(rating, note);
      setOutcomeOpen(false);
      setNote("");
    } finally {
      setSavingOutcome(false);
    }
  }

  return (
    <motion.article
      layout
      className={`panel space-y-3 p-3.5 sm:space-y-4 sm:p-5 ${statusStyles[action.status]}`}
      transition={softSpring}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="display text-xl text-[var(--ink)]">
            {tOrFallback(`plan.${action.id}.title`, action.title)}
          </h3>
          <p className="mt-1 text-sm text-[var(--muted)]">
            {tOrFallback(`plan.${action.id}.detail`, action.detail)}
          </p>
        </div>
        <AnimatePresence mode="wait">
          <motion.span
            key={action.status}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            className="border border-[var(--ink)] bg-[var(--parchment)] px-3 py-1 font-[family-name:var(--font-mono)] text-xs font-bold uppercase tracking-wide"
          >
            {t(`common.${action.status}`)}
          </motion.span>
        </AnimatePresence>
      </div>

      <div className="border border-[var(--ink)] bg-[var(--parchment)] px-4 py-3">
        <p className="mono-label mb-1 text-[var(--leaf-deep)]">{t("common.why")}</p>
        <p className="text-sm leading-relaxed text-[var(--ink)]">
          {tOrFallback(`plan.${action.id}.why`, action.why)}
        </p>
      </div>

      <div className="flex flex-wrap gap-4 text-sm">
        <div>
          <p className="text-xs text-[var(--muted)]">{t("common.estCost")}</p>
          <p className="font-bold text-[var(--soil-deep)]">৳{action.costBdt}</p>
        </div>
        <div>
          <p className="text-xs text-[var(--muted)]">{t("common.expectedBenefit")}</p>
          <p className="font-bold text-[var(--leaf-deep)]">
            {tOrFallback(`plan.${action.id}.benefit`, action.expectedBenefit)}
          </p>
        </div>
      </div>

      {action.status === "pending" ? (
        <div className="flex flex-wrap gap-3 pt-1">
          <motion.button
            type="button"
            className="btn btn-accept"
            disabled={disabled}
            whileTap={{ scale: 0.98 }}
            onClick={onAccept}
          >
            {t("common.accept")}
          </motion.button>
          <motion.button
            type="button"
            className="btn btn-reject"
            disabled={disabled}
            whileTap={{ scale: 0.98 }}
            onClick={onReject}
          >
            {t("common.reject")}
          </motion.button>
        </div>
      ) : (
        <div className="space-y-3 pt-1">
          <div className="flex flex-wrap items-center gap-3">
            {onUndo ? (
              <button
                type="button"
                className="btn btn-secondary text-sm"
                disabled={disabled}
                onClick={onUndo}
              >
                {t("plan.undo")}
              </button>
            ) : null}
            {onLogOutcome && !loggedOutcome ? (
              <button
                type="button"
                className="btn btn-secondary text-sm"
                disabled={disabled}
                onClick={() => setOutcomeOpen((open) => !open)}
              >
                {t("plan.logOutcome")}
              </button>
            ) : null}
            {loggedOutcome ? (
              <span className="border border-[var(--leaf)] bg-[rgba(35,79,50,0.08)] px-3 py-1.5 text-xs font-semibold text-[var(--leaf-deep)]">
                {t("plan.outcomeSaved", {
                  rating: t(`plan.outcome.${loggedOutcome.rating}`),
                })}
              </span>
            ) : null}
          </div>

          {outcomeOpen && onLogOutcome ? (
            <div className="space-y-3 border border-[var(--ink)] bg-[var(--parchment)] p-3">
              <div className="flex flex-wrap gap-2">
                {(["helped", "neutral", "hurt"] as const).map((option) => (
                  <button
                    key={option}
                    type="button"
                    onClick={() => setRating(option)}
                    className={`border px-3 py-1.5 text-xs font-bold uppercase tracking-wide ${
                      rating === option
                        ? "border-[var(--ink)] bg-[var(--ink)] text-[var(--newsprint)]"
                        : "border-[rgba(22,21,20,0.25)] bg-[var(--newsprint)] text-[var(--ink)]"
                    }`}
                  >
                    {t(`plan.outcome.${option}`)}
                  </button>
                ))}
              </div>
              <input
                type="text"
                value={note}
                maxLength={500}
                onChange={(e) => setNote(e.target.value)}
                placeholder={t("plan.outcomeNotePlaceholder")}
                className="w-full border border-[var(--ink)] bg-[var(--newsprint)] px-3 py-2 text-sm outline-none focus:border-[var(--leaf)]"
              />
              <button
                type="button"
                className="btn btn-primary text-sm"
                disabled={savingOutcome}
                onClick={() => void submitOutcome()}
              >
                {t("plan.saveOutcome")}
              </button>
            </div>
          ) : null}
        </div>
      )}
    </motion.article>
  );
}
