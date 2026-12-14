"use client";

import { useCallback, useEffect, useState } from "react";
import type { WorkoutSessionEditInput } from "../engines/workout-session-input";
import { TelegramApiError, telegramWorkoutsApi } from "../telegram/telegram-workouts-api";
import type { WorkoutSession } from "../types/workout";

export type TelegramWorkoutsStatus = "loading" | "ready" | "saving" | "unauthorized" | "error";

const POLL_MS = 10_000;

// Source of truth is the cloud; this hook just polls it (and refreshes on
// focus) so edits made in Atlas show up here too.
export function useTelegramWorkouts(enabled: boolean) {
  const [sessions, setSessions] = useState<WorkoutSession[]>([]);
  const [status, setStatus] = useState<TelegramWorkoutsStatus>("loading");
  const [message, setMessage] = useState<string | null>(null);

  const fail = useCallback((error: unknown) => {
    const unauthorized = error instanceof TelegramApiError && error.status === 401;
    setStatus(unauthorized ? "unauthorized" : "error");
    setMessage(error instanceof Error ? error.message : "Something went wrong");
  }, []);

  const refresh = useCallback(async () => {
    try {
      setSessions(await telegramWorkoutsApi.list());
      setStatus((current) => (current === "saving" ? current : "ready"));
      setMessage(null);
    } catch (error) {
      fail(error);
    }
  }, [fail]);

  useEffect(() => {
    if (!enabled) return;
    const initial = window.setTimeout(() => void refresh(), 0);
    const interval = window.setInterval(() => void refresh(), POLL_MS);
    const onVisible = () => document.visibilityState === "visible" && void refresh();
    document.addEventListener("visibilitychange", onVisible);
    return () => { window.clearTimeout(initial); window.clearInterval(interval); document.removeEventListener("visibilitychange", onVisible); };
  }, [enabled, refresh]);

  const mutate = useCallback(async (action: () => Promise<unknown>) => {
    setStatus("saving");
    try { await action(); await refresh(); return true; } catch (error) { fail(error); return false; }
  }, [fail, refresh]);

  const save = useCallback((input: WorkoutSessionEditInput) => mutate(() => telegramWorkoutsApi.save(input)), [mutate]);
  const remove = useCallback((id: string) => mutate(() => telegramWorkoutsApi.remove(id)), [mutate]);

  return { sessions, status, message, save, remove, refresh } as const;
}
