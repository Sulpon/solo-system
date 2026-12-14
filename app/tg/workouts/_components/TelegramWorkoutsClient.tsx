"use client";

import Script from "next/script";
import { useState } from "react";
import { getLocalDayKey } from "../../../(app)/_lib/local-day";
import { useTelegramWorkouts } from "../../../(app)/_lib/hooks/useTelegramWorkouts";
import type { WorkoutSession } from "../../../(app)/_lib/types/workout";
import { TelegramSessionEditor } from "./TelegramSessionEditor";

const STATUS_LABEL = { loading: "Connecting", ready: "Synced", saving: "Saving", unauthorized: "Locked", error: "Offline" } as const;

export function TelegramWorkoutsClient() {
  const [scriptReady, setScriptReady] = useState(false);
  const { sessions, status, message, save, remove } = useTelegramWorkouts(scriptReady);
  const [editing, setEditing] = useState<WorkoutSession | "new" | null>(null);

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-xl flex-col gap-4 bg-[#04060f] p-4 text-slate-100">
      <Script
        src="https://telegram.org/js/telegram-web-app.js"
        strategy="afterInteractive"
        onReady={() => { window.Telegram?.WebApp?.ready?.(); window.Telegram?.WebApp?.expand?.(); setScriptReady(true); }}
      />
      <header className="flex items-center justify-between">
        <div>
          <p className="text-[10px] uppercase tracking-[0.2em] text-cyan-300">Atlas · Training</p>
          <h1 className="text-xl font-semibold">Workouts</h1>
        </div>
        <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1 text-[11px] text-cyan-200">{STATUS_LABEL[status]}</span>
      </header>

      {status === "unauthorized" && <p className="rounded-xl border border-rose-400/30 bg-rose-500/10 p-3 text-sm">Open this from your own Telegram bot. This account isn&apos;t allowed here.</p>}
      {status === "error" && message && <p className="rounded-xl border border-amber-400/30 bg-amber-500/10 p-3 text-sm">{message}</p>}

      {editing ? (
        <TelegramSessionEditor
          session={editing === "new" ? null : editing}
          busy={status === "saving"}
          onCancel={() => setEditing(null)}
          onSave={async (input) => { if (await save(input)) setEditing(null); }}
          onDelete={editing === "new" ? undefined : async () => { if (await remove(editing.id)) setEditing(null); }}
        />
      ) : (
        <>
          <button className="rounded-xl bg-gradient-to-r from-violet-500 to-cyan-400 px-4 py-3 text-sm font-semibold text-slate-950" onClick={() => setEditing("new")}>+ Log workout</button>
          <ul className="flex flex-col gap-2">
            {sessions.map((session) => (
              <li key={session.id}>
                <button className="w-full rounded-xl border border-white/10 bg-white/5 p-3 text-left backdrop-blur" onClick={() => setEditing(session)}>
                  <span className="block text-sm font-medium">{session.templateTitle || "Workout"}</span>
                  <span className="block text-[11px] text-slate-400">
                    {getLocalDayKey(session.endedAt)} · {session.exerciseLogs.length} exercises · {Math.round(session.totalVolume).toLocaleString()} volume · {Math.round(session.durationSeconds / 60)} min
                  </span>
                </button>
              </li>
            ))}
            {sessions.length === 0 && status === "ready" && <li className="text-sm text-slate-400">No workouts yet.</li>}
          </ul>
        </>
      )}
    </main>
  );
}
