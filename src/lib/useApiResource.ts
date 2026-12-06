"use client";

import { useCallback, useEffect, useState } from "react";

export function useApiResource<T>(load: () => Promise<T>) {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;

    load()
      .then((result) => {
        if (active) {
          setData(result);
          setError(false);
        }
      })
      .catch(() => {
        if (active) setError(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [attempt, load]);

  const retry = useCallback(() => {
    setError(false);
    setLoading(true);
    setAttempt((current) => current + 1);
  }, []);

  return { data, setData, loading, error, retry };
}
