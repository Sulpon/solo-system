import type { Metadata, Viewport } from "next";
import { TelegramWorkoutsClient } from "./_components/TelegramWorkoutsClient";

// Opened inside Telegram (bot menu button / Mini App URL). Deliberately lives
// outside the (app) group: no Atlas shell or Google sign-in - the server
// authenticates every request from Telegram's signed initData instead.
export const metadata: Metadata = { title: "Atlas Workouts" };
export const viewport: Viewport = { themeColor: "#04060f", width: "device-width", initialScale: 1, viewportFit: "cover" };

export default function TelegramWorkoutsPage() {
  return <TelegramWorkoutsClient />;
}
