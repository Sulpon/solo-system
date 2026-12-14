import { describe, expect, it } from "vitest";
import { mergeAtlasSnapshots } from "../../sync/merge-atlas-snapshot";
import { STORAGE_KEYS } from "../../storage-keys";
import type { ExerciseLog, WorkoutSession } from "../../types/workout";
import { parseWorkoutSessionEditInput } from "../workout-session-input";
import { readWorkoutSessions, removeWorkoutSession, upsertWorkoutSession } from "../workout-snapshot-engine";

const log = (weight: number, reps: number): ExerciseLog => ({
  id: "log-1", name: "Bench", unit: "kg", order: 0, templateExerciseId: null,
  sets: [{ id: "set-1", setNumber: 1, weight, reps, unit: "kg", completedAt: "2026-12-14T10:00:00.000Z" }],
});
const input = (extra: object = {}) => ({ endedAt: "2026-12-14T10:00:00.000Z", durationMinutes: 30, exerciseLogs: [log(80, 8)], ...extra });
const NOW = new Date("2026-12-14T12:00:00.000Z");

describe("workout snapshot engine", () => {
  it("adds a session with recomputed volume, preserving other keys", () => {
    const parsed = parseWorkoutSessionEditInput(input())!;
    const { snapshot, result } = upsertWorkoutSession({ "menace-other": "1" }, parsed, NOW);
    expect(result.totalVolume).toBe(640);
    expect(result.updatedAt).toBe(NOW.toISOString());
    expect(snapshot["menace-other"]).toBe("1");
    expect(readWorkoutSessions(snapshot)).toHaveLength(1);
  });

  it("edits in place by id and keeps linked data", () => {
    const first = upsertWorkoutSession({}, parseWorkoutSessionEditInput(input())!, NOW);
    const edited = upsertWorkoutSession(first.snapshot, parseWorkoutSessionEditInput(input({ id: first.result.id, exerciseLogs: [log(100, 5)] }))!, new Date("2026-12-14T13:00:00.000Z"));
    const sessions = readWorkoutSessions(edited.snapshot);
    expect(sessions).toHaveLength(1);
    expect(sessions[0].totalVolume).toBe(500);
  });

  it("delete leaves a tombstone so an older device cannot resurrect it", () => {
    const added = upsertWorkoutSession({}, parseWorkoutSessionEditInput(input())!, NOW);
    const staleDevice = { ...added.snapshot };
    const deleted = removeWorkoutSession(added.snapshot, added.result.id, new Date("2026-12-14T14:00:00.000Z"));
    expect(deleted.result).toBe(true);
    const merged = mergeAtlasSnapshots(staleDevice, deleted.snapshot);
    expect(readWorkoutSessions(merged)).toHaveLength(0);
  });

  it("an Atlas device with the old copy takes the Telegram edit on merge", () => {
    const first = upsertWorkoutSession({}, parseWorkoutSessionEditInput(input())!, NOW);
    const atlasLocal = { ...first.snapshot };
    const edited = upsertWorkoutSession(first.snapshot, parseWorkoutSessionEditInput(input({ id: first.result.id, exerciseLogs: [log(100, 5)] }))!, new Date("2026-12-14T13:00:00.000Z"));
    const merged = mergeAtlasSnapshots(atlasLocal, edited.snapshot);
    expect((JSON.parse(merged[STORAGE_KEYS.workoutSessions]) as WorkoutSession[])[0].totalVolume).toBe(500);
  });

  it("deleting an unknown id changes nothing", () => {
    const snap = { a: "1" };
    expect(removeWorkoutSession(snap, "nope").snapshot).toBe(snap);
  });
});

describe("parseWorkoutSessionEditInput", () => {
  it("rejects malformed or out-of-range payloads", () => {
    expect(parseWorkoutSessionEditInput(null)).toBeNull();
    expect(parseWorkoutSessionEditInput(input({ durationMinutes: -1 }))).toBeNull();
    expect(parseWorkoutSessionEditInput(input({ endedAt: "nope" }))).toBeNull();
    expect(parseWorkoutSessionEditInput(input({ exerciseLogs: [{ ...log(1e6, 1) }] }))).toBeNull();
  });
});
