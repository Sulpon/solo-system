"use client";

import { useState } from "react";
import type { WorkoutSessionEditInput } from "../../../(app)/_lib/engines/workout-session-input";
import { getLocalDayKey, parseLocalDayKey } from "../../../(app)/_lib/local-day";
import type { ExerciseLog, ExerciseUnit, WorkoutSession } from "../../../(app)/_lib/types/workout";
import { appendSetToLog, createAdHocExerciseLog, createDefaultSetInput } from "../../../(app)/_lib/workout-storage";

type Props = Readonly<{
  session: WorkoutSession | null;
  busy: boolean;
  onSave: (input: WorkoutSessionEditInput) => void;
  onCancel: () => void;
  onDelete?: () => void;
}>;

const field = "w-full rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-sm outline-none focus:border-cyan-400";
const small = "rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-xs";

// endedAt keeps the original time of day when the date is unchanged; on a new
// date it uses the phone's local time so the day lands correctly in Atlas.
function resolveEndedAt(session: WorkoutSession | null, date: string): string {
  if (session && getLocalDayKey(session.endedAt) === date) return session.endedAt;
  const target = parseLocalDayKey(date);
  const now = new Date();
  target.setHours(now.getHours(), now.getMinutes(), now.getSeconds(), 0);
  return target.toISOString();
}

export function TelegramSessionEditor({ session, busy, onSave, onCancel, onDelete }: Props) {
  const [date, setDate] = useState(() => getLocalDayKey(session?.endedAt ?? new Date()));
  const [title, setTitle] = useState(session?.templateTitle ?? "");
  const [minutes, setMinutes] = useState(session ? Math.round(session.durationSeconds / 60) : 45);
  const [notes, setNotes] = useState(session?.notes ?? "");
  const [logs, setLogs] = useState<ExerciseLog[]>(() => [...(session?.exerciseLogs ?? [])]);

  const patchLog = (id: string, fn: (log: ExerciseLog) => ExerciseLog) => setLogs((all) => all.map((log) => (log.id === id ? fn(log) : log)));
  const patchSet = (logId: string, setId: string, patch: { weight?: number; reps?: number }) =>
    patchLog(logId, (log) => ({ ...log, sets: log.sets.map((set) => (set.id === setId ? { ...set, ...patch } : set)) }));

  return (
    <section className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-2">
        <input className={field} placeholder="Title" value={title} onChange={(e) => setTitle(e.target.value)} />
        <input className={field} type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} />
        <label className="col-span-2 flex items-center gap-2 text-xs text-slate-400">Duration
          <input className={`${field} max-w-24`} type="number" min={0} value={minutes} onChange={(e) => setMinutes(Math.max(0, Number(e.target.value) || 0))} /> min
        </label>
      </div>

      {logs.map((log) => (
        <div key={log.id} className="flex flex-col gap-2 rounded-xl border border-white/10 bg-white/5 p-3">
          <div className="flex gap-2">
            <input className={field} placeholder="Exercise" value={log.name} onChange={(e) => patchLog(log.id, (l) => ({ ...l, name: e.target.value }))} />
            <select className={`${small} w-24`} value={log.unit} onChange={(e) => patchLog(log.id, (l) => ({ ...l, unit: e.target.value as ExerciseUnit }))}>
              <option value="kg">kg</option><option value="lbs">lbs</option><option value="bodyweight">bw</option>
            </select>
            <button className={small} onClick={() => setLogs((all) => all.filter((l) => l.id !== log.id))} aria-label="Remove exercise">✕</button>
          </div>
          {log.sets.map((set, index) => (
            <div key={set.id} className="flex items-center gap-2 text-xs text-slate-400">
              <span className="w-8">#{index + 1}</span>
              <input className={field} type="number" inputMode="decimal" min={0} value={set.weight} onChange={(e) => patchSet(log.id, set.id, { weight: Math.max(0, Number(e.target.value) || 0) })} />
              <span>×</span>
              <input className={field} type="number" inputMode="numeric" min={0} value={set.reps} onChange={(e) => patchSet(log.id, set.id, { reps: Math.max(0, Math.floor(Number(e.target.value) || 0)) })} />
              <button className={small} onClick={() => patchLog(log.id, (l) => ({ ...l, sets: l.sets.filter((s) => s.id !== set.id).map((s, i) => ({ ...s, setNumber: i + 1 })) }))} aria-label="Remove set">✕</button>
            </div>
          ))}
          <button className={small} onClick={() => patchLog(log.id, (l) => appendSetToLog(l, createDefaultSetInput(l)))}>+ Set</button>
        </div>
      ))}
      <button className={small} onClick={() => setLogs((all) => [...all, createAdHocExerciseLog("", "kg", all.length)])}>+ Exercise</button>

      <textarea className={field} rows={3} placeholder="Notes" value={notes} onChange={(e) => setNotes(e.target.value)} />

      <div className="flex gap-2">
        <button className="flex-1 rounded-xl bg-gradient-to-r from-violet-500 to-cyan-400 px-4 py-3 text-sm font-semibold text-slate-950 disabled:opacity-50" disabled={busy}
          onClick={() => onSave({ ...(session ? { id: session.id } : {}), endedAt: resolveEndedAt(session, date), durationMinutes: minutes, templateTitle: title, notes, exerciseLogs: logs.filter((log) => log.name.trim()) })}>
          {busy ? "Saving…" : "Save"}
        </button>
        <button className={small} onClick={onCancel}>Cancel</button>
        {onDelete && <button className={`${small} text-rose-300`} disabled={busy} onClick={() => window.confirm("Delete this workout?") && onDelete()}>Delete</button>}
      </div>
    </section>
  );
}
