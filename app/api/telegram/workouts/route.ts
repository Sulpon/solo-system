import { NextResponse } from "next/server";
import { parseWorkoutSessionEditInput } from "../../../(app)/_lib/engines/workout-session-input";
import { readWorkoutSessions, removeWorkoutSession, upsertWorkoutSession } from "../../../(app)/_lib/engines/workout-snapshot-engine";
import { CloudRepositoryError, mutateCloudSnapshot, readCloudSnapshot } from "../../../(app)/_lib/server/workout-cloud-repository";
import { verifyTelegramInitData } from "../../../(app)/_lib/telegram/verify-init-data";

// Thin transport for the Telegram Mini App: authenticate, validate, delegate
// to the workout snapshot engine. Owns no business logic.

export const dynamic = "force-dynamic";

const MAX_LIST = 120;

async function isOwner(request: Request): Promise<boolean> {
  const header = request.headers.get("authorization") ?? "";
  if (!header.startsWith("tma ")) return false;

  return verifyTelegramInitData({
    initData: header.slice(4),
    botToken: process.env.TELEGRAM_BOT_TOKEN ?? "",
    ownerTelegramId: process.env.TELEGRAM_OWNER_ID ?? "",
  });
}

function fail(error: unknown): NextResponse {
  if (error instanceof CloudRepositoryError) {
    const status = error.code === "not_configured" ? 503 : 409;
    return NextResponse.json({ error: error.code, message: error.message }, { status });
  }

  console.error("[telegram/workouts]", error);
  return NextResponse.json({ error: "server_error" }, { status: 500 });
}

export async function GET(request: Request) {
  if (!(await isOwner(request))) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  try {
    const sessions = readWorkoutSessions(await readCloudSnapshot())
      .sort((a, b) => b.endedAt.localeCompare(a.endedAt))
      .slice(0, MAX_LIST);
    return NextResponse.json({ sessions }, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    return fail(error);
  }
}

export async function PUT(request: Request) {
  if (!(await isOwner(request))) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const input = parseWorkoutSessionEditInput(await request.json().catch(() => null));
  if (!input) return NextResponse.json({ error: "invalid_body" }, { status: 400 });

  try {
    const session = await mutateCloudSnapshot((snapshot) => upsertWorkoutSession(snapshot, input));
    return NextResponse.json({ session });
  } catch (error) {
    return fail(error);
  }
}

export async function DELETE(request: Request) {
  if (!(await isOwner(request))) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const id = new URL(request.url).searchParams.get("id");
  if (!id || id.length > 80) return NextResponse.json({ error: "invalid_id" }, { status: 400 });

  try {
    const removed = await mutateCloudSnapshot((snapshot) => removeWorkoutSession(snapshot, id));
    return NextResponse.json({ removed });
  } catch (error) {
    return fail(error);
  }
}
