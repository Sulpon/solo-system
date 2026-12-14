import type { WorkoutSession } from "../types/workout";
import type { WorkoutSessionEditInput } from "../engines/workout-session-input";

// Browser-side client for /api/telegram/workouts. Auth is Telegram's signed
// initData, re-verified by the server on every request.

declare global {
  interface Window {
    Telegram?: { WebApp?: { initData?: string; ready?: () => void; expand?: () => void } };
  }
}

export class TelegramApiError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

async function request<T>(method: string, query = "", body?: unknown): Promise<T> {
  const response = await fetch(`/api/telegram/workouts${query}`, {
    method,
    headers: { "content-type": "application/json", authorization: `tma ${window.Telegram?.WebApp?.initData ?? ""}` },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });

  if (!response.ok) {
    const detail = (await response.json().catch(() => null)) as { message?: string; error?: string } | null;
    throw new TelegramApiError(response.status, detail?.message ?? detail?.error ?? `Request failed (${response.status})`);
  }

  return response.json() as Promise<T>;
}

export const telegramWorkoutsApi = {
  list: () => request<{ sessions: WorkoutSession[] }>("GET").then((result) => result.sessions),
  save: (input: WorkoutSessionEditInput) => request<{ session: WorkoutSession }>("PUT", "", input).then((result) => result.session),
  remove: (id: string) => request<{ removed: boolean }>("DELETE", `?id=${encodeURIComponent(id)}`),
};
