import { createClient } from "@supabase/supabase-js";
import type { AtlasSnapshot } from "../atlas-snapshot";
import type { SnapshotMutation } from "../engines/workout-snapshot-engine";

// Server-only access (never import from client code) to the owner's cloud snapshot row (user_atlas_data) using
// the service role. Single-owner by design: ATLAS_OWNER_USER_ID is the
// Supabase auth user whose row Telegram edits. The service key never reaches
// the browser (no NEXT_PUBLIC_ prefix).

const TABLE = "user_atlas_data";
const MAX_ATTEMPTS = 4;

export class CloudRepositoryError extends Error {
  constructor(readonly code: "not_configured" | "not_synced" | "conflict", message: string) {
    super(message);
  }
}

function getClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const userId = process.env.ATLAS_OWNER_USER_ID;

  if (!url || !key || !userId) {
    throw new CloudRepositoryError("not_configured", "Set NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY and ATLAS_OWNER_USER_ID.");
  }

  return { userId, supabase: createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } }) };
}

async function readRow(): Promise<{ data: AtlasSnapshot; version: number }> {
  const { supabase, userId } = getClient();
  const { data, error } = await supabase.from(TABLE).select("data, version").eq("user_id", userId).maybeSingle();

  if (error) throw error;

  // Never create the row from here: Atlas's first-sync reconciliation owns
  // that, and a row born server-side would look like "unexpected cloud data".
  if (!data) throw new CloudRepositoryError("not_synced", "Open Atlas and sign in once so cloud sync creates your data first.");

  return { data: data.data as AtlasSnapshot, version: data.version as number };
}

export async function readCloudSnapshot(): Promise<AtlasSnapshot> {
  return (await readRow()).data;
}

// Read-modify-write with the same optimistic-concurrency token Atlas clients
// use, retried on a lost race so a concurrent Atlas push is never overwritten.
export async function mutateCloudSnapshot<T>(mutate: (snapshot: AtlasSnapshot) => SnapshotMutation<T>): Promise<T> {
  const { supabase, userId } = getClient();

  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
    const { data, version } = await readRow();
    const { snapshot, result } = mutate(data);

    if (snapshot === data) return result; // nothing changed

    const { data: updated, error } = await supabase
      .from(TABLE)
      .update({ data: snapshot, version: version + 1, updated_at: new Date().toISOString() })
      .eq("user_id", userId)
      .eq("version", version)
      .select("version");

    if (error) throw error;
    if (updated && updated.length > 0) return result;
  }

  throw new CloudRepositoryError("conflict", "Atlas was syncing at the same moment. Try again.");
}
