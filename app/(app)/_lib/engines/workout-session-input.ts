import type { ExerciseLog, ExerciseUnit, SetLog } from "../types/workout";

// What a remote editor (the Telegram Mini App) may send. Validated by hand
// because it crosses a trust boundary; limits keep one request from bloating
// the single cloud snapshot row.
export type WorkoutSessionEditInput = Readonly<{
  id?: string;
  endedAt: string;
  durationMinutes: number;
  templateTitle?: string;
  notes?: string;
  exerciseLogs: ReadonlyArray<ExerciseLog>;
}>;

const UNITS: ReadonlyArray<ExerciseUnit> = ["kg", "lbs", "bodyweight"];
const MODES = ["bodyweight", "weighted", "assisted"] as const;
const MAX_EXERCISES = 40;
const MAX_SETS = 60;
const MAX_TEXT = 200;
const MAX_NOTES = 4000;

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const text = (value: unknown, max: number): string | undefined => (typeof value === "string" && value.length <= max ? value : undefined);
const num = (value: unknown, min: number, max: number): number | undefined => (typeof value === "number" && Number.isFinite(value) && value >= min && value <= max ? value : undefined);
const iso = (value: unknown): string | undefined => (typeof value === "string" && !Number.isNaN(Date.parse(value)) ? new Date(value).toISOString() : undefined);

function parseSet(raw: unknown): SetLog | null {
  if (!isRecord(raw)) return null;
  const id = text(raw.id, 80);
  const weight = num(raw.weight, 0, 2000);
  const reps = num(raw.reps, 0, 1000);
  const unit = UNITS.find((candidate) => candidate === raw.unit);
  const completedAt = iso(raw.completedAt);
  if (!id || weight === undefined || reps === undefined || !unit || !completedAt) return null;
  const rpe = num(raw.rpe, 0, 10);
  const mode = MODES.find((candidate) => candidate === raw.bodyweightMode);
  const notes = text(raw.notes, MAX_NOTES);

  return {
    id, setNumber: 0, weight, reps: Math.floor(reps), unit, completedAt,
    ...(mode ? { bodyweightMode: mode } : {}),
    ...(rpe !== undefined ? { rpe } : {}),
    ...(notes ? { notes } : {}),
  };
}

function parseExercise(raw: unknown, order: number): ExerciseLog | null {
  if (!isRecord(raw) || !Array.isArray(raw.sets) || raw.sets.length > MAX_SETS) return null;
  const id = text(raw.id, 80);
  const name = text(raw.name, MAX_TEXT)?.trim();
  const unit = UNITS.find((candidate) => candidate === raw.unit);
  if (!id || !name || !unit) return null;
  const sets: SetLog[] = [];

  for (const rawSet of raw.sets) {
    const parsed = parseSet(rawSet);
    if (!parsed) return null;
    sets.push({ ...parsed, setNumber: sets.length + 1 });
  }

  const muscleGroup = text(raw.muscleGroup, MAX_TEXT);
  const templateExerciseId = typeof raw.templateExerciseId === "string" ? text(raw.templateExerciseId, 80) ?? null : null;

  return { id, name, unit, order, sets, templateExerciseId, ...(muscleGroup ? { muscleGroup } : {}) };
}

export function parseWorkoutSessionEditInput(raw: unknown): WorkoutSessionEditInput | null {
  if (!isRecord(raw) || !Array.isArray(raw.exerciseLogs) || raw.exerciseLogs.length > MAX_EXERCISES) return null;
  const endedAt = iso(raw.endedAt);
  const durationMinutes = num(raw.durationMinutes, 0, 24 * 60);
  if (!endedAt || durationMinutes === undefined) return null;

  const exerciseLogs: ExerciseLog[] = [];

  for (const rawExercise of raw.exerciseLogs) {
    const parsed = parseExercise(rawExercise, exerciseLogs.length);
    if (!parsed) return null;
    exerciseLogs.push(parsed);
  }

  const id = raw.id === undefined ? undefined : text(raw.id, 80);
  if (raw.id !== undefined && !id) return null;
  const templateTitle = text(raw.templateTitle, MAX_TEXT)?.trim();
  const notes = text(raw.notes, MAX_NOTES);

  return { endedAt, durationMinutes, exerciseLogs, ...(id ? { id } : {}), ...(templateTitle ? { templateTitle } : {}), ...(notes ? { notes } : {}) };
}
