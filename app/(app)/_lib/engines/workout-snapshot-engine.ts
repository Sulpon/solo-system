import type { AtlasSnapshot } from "../atlas-snapshot";
import { STORAGE_KEYS } from "../storage-keys";
import { compactTombstones, createTombstone, mergeTombstoneLists, parseTombstones, serializeTombstones } from "../sync/deletion-tombstones";
import type { BodyweightEntry } from "../types/bodyweight";
import type { WorkoutSession } from "../types/workout";
import { createWorkoutId } from "../workout-storage";
import { calculateSessionVolume, detectPersonalRecords, estimateCalories, getLatestBodyweightKg } from "./workout-engine";
import type { WorkoutSessionEditInput } from "./workout-session-input";

// Pure edits of the workout-session collection inside a cloud snapshot
// (Record<storageKey, JSON string>). Used by server code that edits workouts
// without a browser/localStorage - the result is merged into every Atlas
// device by the normal mergeAtlasSnapshots path.

function parseArray<T>(raw: string | undefined): T[] {
  if (!raw) return [];
  try {
    const value: unknown = JSON.parse(raw);
    return Array.isArray(value) ? (value as T[]) : [];
  } catch {
    return [];
  }
}

export function readWorkoutSessions(snapshot: AtlasSnapshot): WorkoutSession[] {
  return parseArray<WorkoutSession>(snapshot[STORAGE_KEYS.workoutSessions]);
}

export type SnapshotMutation<T> = Readonly<{ snapshot: AtlasSnapshot; result: T }>;

export function upsertWorkoutSession(snapshot: AtlasSnapshot, input: WorkoutSessionEditInput, now: Date = new Date()): SnapshotMutation<WorkoutSession> {
  const sessions = readWorkoutSessions(snapshot);
  const existing = input.id ? sessions.find((session) => session.id === input.id) : undefined;
  const prior = sessions.filter((session) => session.id !== existing?.id);
  const bodyweight = getLatestBodyweightKg(parseArray<BodyweightEntry>(snapshot[STORAGE_KEYS.bodyweightEntries]));

  const exerciseLogs = input.exerciseLogs.filter((log) => log.sets.length > 0).map((log, order) => ({ ...log, order }));
  const durationSeconds = Math.round(input.durationMinutes * 60);
  const startedAt = new Date(new Date(input.endedAt).getTime() - durationSeconds * 1000).toISOString();

  const draft: WorkoutSession = {
    ...existing,
    id: existing?.id ?? input.id ?? createWorkoutId("workout"),
    templateTitle: input.templateTitle,
    startedAt,
    endedAt: input.endedAt,
    durationSeconds,
    exerciseLogs,
    totalVolume: calculateSessionVolume(exerciseLogs),
    estimatedCalories: estimateCalories(durationSeconds, bodyweight),
    personalRecordsAchieved: [],
    notes: input.notes,
    linkedQuestId: existing?.linkedQuestId ?? null,
    updatedAt: now.toISOString(),
  };
  const session: WorkoutSession = { ...draft, personalRecordsAchieved: detectPersonalRecords(draft, prior) };
  const next = existing ? sessions.map((item) => (item.id === session.id ? session : item)) : [...sessions, session];

  return { snapshot: { ...snapshot, [STORAGE_KEYS.workoutSessions]: JSON.stringify(next) }, result: session };
}

export function removeWorkoutSession(snapshot: AtlasSnapshot, id: string, now: Date = new Date()): SnapshotMutation<boolean> {
  const sessions = readWorkoutSessions(snapshot);

  if (!sessions.some((session) => session.id === id)) {
    return { snapshot, result: false };
  }

  // Deleting must leave a tombstone, or the next device merge would resurrect
  // the session (an absence is indistinguishable from "never synced here").
  const tombstones = compactTombstones(
    mergeTombstoneLists(parseTombstones(snapshot[STORAGE_KEYS.deletionTombstones]), [createTombstone(STORAGE_KEYS.workoutSessions, id, now.toISOString())]),
    now,
  );

  return {
    snapshot: {
      ...snapshot,
      [STORAGE_KEYS.workoutSessions]: JSON.stringify(sessions.filter((session) => session.id !== id)),
      [STORAGE_KEYS.deletionTombstones]: serializeTombstones(tombstones),
    },
    result: true,
  };
}
