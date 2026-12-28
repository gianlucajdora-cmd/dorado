"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AppError } from "./errors";

export interface AsyncState<T> {
  data?: T;
  error?: AppError;
  loading: boolean;
  retry: () => void;
}

/**
 * Runs `load` whenever `key` changes and cancels the previous run.
 * A null key means there is nothing to load yet.
 */
export function useAsync<T>(key: string | null, load: (signal: AbortSignal) => Promise<T>): AsyncState<T> {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ run: string; data?: T; error?: AppError }>();
  const latestLoad = useRef(load);
  useEffect(() => {
    latestLoad.current = load;
  });

  const run = key === null ? null : `${attempt}|${key}`;
  useEffect(() => {
    if (run === null) return;
    const controller = new AbortController();
    latestLoad.current(controller.signal).then(
      (data) => {
        if (!controller.signal.aborted) setResult({ run, data });
      },
      (error: unknown) => {
        if (controller.signal.aborted) return;
        const known = error instanceof AppError ? error : new AppError("INTERNAL", "Something went wrong. Try again.");
        setResult({ run, error: known });
      },
    );
    return () => controller.abort();
  }, [run]);

  const retry = useCallback(() => setAttempt((value) => value + 1), []);
  const current = result?.run === run ? result : undefined;
  return { data: current?.data, error: current?.error, loading: run !== null && !current, retry };
}
