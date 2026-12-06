"use client";

import { PageEnter } from "@/components/PageEnter";

export function ApiPageState({
  loading,
  loadingText,
  errorText,
  retryText,
  onRetry,
}: {
  loading: boolean;
  loadingText: string;
  errorText: string;
  retryText: string;
  onRetry: () => void;
}) {
  return (
    <PageEnter>
      <section className="panel flex min-h-32 flex-col items-start justify-center gap-3 p-6">
        {loading ? (
          <p role="status" className="animate-pulse text-sm text-[var(--muted)]">
            {loadingText}
          </p>
        ) : (
          <>
            <p role="alert" className="text-sm text-[var(--danger)]">
              {errorText}
            </p>
            <button type="button" className="btn btn-secondary" onClick={onRetry}>
              {retryText}
            </button>
          </>
        )}
      </section>
    </PageEnter>
  );
}
