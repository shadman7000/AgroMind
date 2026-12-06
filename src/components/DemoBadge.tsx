"use client";

import { useEffect, useState } from "react";
import { useLocale } from "@/i18n/LocaleProvider";

export function DemoBadge() {
  const { t } = useLocale();
  const [apiStatus, setApiStatus] = useState<"checking" | "connected" | "unavailable">("checking");

  useEffect(() => {
    let cancelled = false;

    void fetch("/api/health", { cache: "no-store" })
      .then((response) => {
        if (!cancelled) {
          setApiStatus(response.ok ? "connected" : "unavailable");
        }
      })
      .catch(() => {
        if (!cancelled) {
          setApiStatus("unavailable");
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <>
      <span className="demo-badge" title={t("common.demoBadgeTitle")}>
        <span aria-hidden>◎</span>
        {t("common.demoBadge")}
      </span>
      <span
        className="font-[family-name:var(--font-mono)] text-[10px] uppercase tracking-widest text-[rgba(243,239,230,0.75)]"
        aria-live="polite"
      >
        {t(`common.api.${apiStatus}`)}
      </span>
    </>
  );
}
