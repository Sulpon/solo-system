// Validates Telegram Mini App `initData` server-side:
// https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app
// Pure (Web Crypto only) so it is unit-testable and never touches Atlas data.

const encoder = new TextEncoder();

async function hmacSha256(key: BufferSource, message: string): Promise<ArrayBuffer> {
  const cryptoKey = await crypto.subtle.importKey("raw", key, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return crypto.subtle.sign("HMAC", cryptoKey, encoder.encode(message));
}

function toHex(buffer: ArrayBuffer): string {
  return [...new Uint8Array(buffer)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) {
    return false;
  }

  let diff = 0;

  for (let index = 0; index < a.length; index += 1) {
    diff |= a.charCodeAt(index) ^ b.charCodeAt(index);
  }

  return diff === 0;
}

export type VerifyInitDataOptions = Readonly<{
  initData: string;
  botToken: string;
  ownerTelegramId: string;
  nowMs?: number;
  maxAgeSeconds?: number;
}>;

export async function verifyTelegramInitData({ initData, botToken, ownerTelegramId, nowMs = Date.now(), maxAgeSeconds = 60 * 60 * 24 }: VerifyInitDataOptions): Promise<boolean> {
  if (!initData || !botToken || !ownerTelegramId) {
    return false;
  }

  const params = new URLSearchParams(initData);
  const hash = params.get("hash");

  if (!hash) {
    return false;
  }

  params.delete("hash");
  const dataCheckString = [...params.entries()]
    .map(([key, value]) => `${key}=${value}`)
    .sort()
    .join("\n");

  const secretKey = await hmacSha256(encoder.encode("WebAppData"), botToken);
  const expected = toHex(await hmacSha256(secretKey, dataCheckString));

  if (!constantTimeEqual(expected, hash)) {
    return false;
  }

  const authDate = Number(params.get("auth_date"));

  if (!Number.isFinite(authDate) || authDate <= 0 || nowMs / 1000 - authDate > maxAgeSeconds) {
    return false;
  }

  try {
    const user = JSON.parse(params.get("user") ?? "{}") as { id?: number | string };
    return String(user.id) === ownerTelegramId;
  } catch {
    return false;
  }
}
