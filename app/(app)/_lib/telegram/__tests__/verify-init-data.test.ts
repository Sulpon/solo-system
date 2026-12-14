import { describe, expect, it } from "vitest";
import { verifyTelegramInitData } from "../verify-init-data";

const enc = new TextEncoder();
async function hmac(key: BufferSource, msg: string) {
  const k = await crypto.subtle.importKey("raw", key, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return crypto.subtle.sign("HMAC", k, enc.encode(msg));
}
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");

async function sign(botToken: string, fields: Record<string, string>) {
  const check = Object.entries(fields).map(([k, v]) => `${k}=${v}`).sort().join("\n");
  const hash = hex(await hmac(await hmac(enc.encode("WebAppData"), botToken), check));
  return new URLSearchParams({ ...fields, hash }).toString();
}

const NOW = 1_800_000_000_000;
const fields = (id: number, authDate = NOW / 1000 - 60) => ({ auth_date: String(authDate), query_id: "q", user: JSON.stringify({ id, first_name: "M" }) });

describe("verifyTelegramInitData", () => {
  it("accepts a correctly signed payload from the owner", async () => {
    const initData = await sign("tok", fields(42));
    expect(await verifyTelegramInitData({ initData, botToken: "tok", ownerTelegramId: "42", nowMs: NOW })).toBe(true);
  });
  it("rejects another Telegram user, a wrong bot token, tampering and stale data", async () => {
    const initData = await sign("tok", fields(42));
    expect(await verifyTelegramInitData({ initData, botToken: "tok", ownerTelegramId: "7", nowMs: NOW })).toBe(false);
    expect(await verifyTelegramInitData({ initData, botToken: "other", ownerTelegramId: "42", nowMs: NOW })).toBe(false);
    expect(await verifyTelegramInitData({ initData: initData.replace("42", "43"), botToken: "tok", ownerTelegramId: "43", nowMs: NOW })).toBe(false);
    const stale = await sign("tok", fields(42, NOW / 1000 - 3 * 86400));
    expect(await verifyTelegramInitData({ initData: stale, botToken: "tok", ownerTelegramId: "42", nowMs: NOW })).toBe(false);
  });
  it("rejects empty input and missing config", async () => {
    expect(await verifyTelegramInitData({ initData: "", botToken: "tok", ownerTelegramId: "42" })).toBe(false);
    expect(await verifyTelegramInitData({ initData: "hash=x", botToken: "", ownerTelegramId: "42" })).toBe(false);
  });
});
