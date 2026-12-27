import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { sendNotification } from "web-push";
import { notificationTarget } from "@smarthost/shared";
import { serverEnv } from "@/lib/env";
import { notificationHref } from "@/lib/notification-link";

export interface PushConfig {
  subject: string;
  publicKey: string;
  privateKey: string;
}
export interface PushDevice {
  id: string;
  endpoint: string;
  /** null for the mobile app, whose endpoint is an Expo push token */
  p256dh: string | null;
  auth: string | null;
}
export interface PushRow {
  notification_id: string;
  owner_id: string | null;
  recipient_user_id: string;
  type: string;
  title: string;
  body: string;
  data: unknown;
  devices: PushDevice[];
}
/** What public/sw.js receives. */
export interface PushPayload {
  title: string;
  body: string;
  url: string;
  tag: string;
}

/** null when push is not set up. The push services want a public https contact address: the site itself. */
export function pushConfig(): PushConfig | null {
  const { VAPID_PUBLIC_KEY: publicKey, VAPID_PRIVATE_KEY: privateKey, SITE_URL: subject } = serverEnv();
  return publicKey && privateKey && subject?.startsWith("https://") ? { subject, publicKey, privateKey } : null;
}

/** The landlord and staff notices open the management pages, everything else is for the renter. */
export function pushPayload(n: Omit<PushRow, "devices">): PushPayload {
  // private.notify marks the copies managers and staff receive
  const manage = (n.data as { side?: unknown } | null)?.side === "manage";
  const area = n.type.startsWith("plan_change") || n.type === "verification_submitted" ? "admin" : manage || n.owner_id === n.recipient_user_id || n.type.startsWith("employee") || n.type === "maintenance_assigned" ? "dashboard" : "portal";
  return {
    title: n.title.slice(0, 120),
    body: n.body.slice(0, 400),
    url: notificationHref(area, n) ?? (area === "portal" ? "/portal/notifications" : `/${area}`),
    tag: n.notification_id,
  };
}

export type SendResult = "sent" | "gone" | "retry" | "rejected";

export async function sendToDevice(config: PushConfig, device: Omit<PushDevice, "id">, payload: PushPayload): Promise<SendResult> {
  if (!device.p256dh || !device.auth) return "rejected";
  try {
    await sendNotification({ endpoint: device.endpoint, keys: { p256dh: device.p256dh, auth: device.auth } }, JSON.stringify(payload), {
      vapidDetails: config,
      TTL: 24 * 60 * 60,
      timeout: 8000,
      urgency: "high",
    });
    return "sent";
  } catch (error) {
    const status = (error as { statusCode?: number } | null)?.statusCode;
    if (status === 404 || status === 410) return "gone";
    // never log the endpoint: whoever has it can address the device
    console.error("[push] send failed", status ?? "NETWORK");
    return !status || status === 429 || status >= 500 ? "retry" : "rejected";
  }
}

const EXPO_API = "https://exp.host/--/api/v2/push";
const isApp = (d: PushDevice) => d.endpoint.startsWith("Expo");

async function expoPost(path: string, body: unknown): Promise<unknown> {
  const res = await fetch(`${EXPO_API}/${path}`, {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw Object.assign(new Error("expo"), { statusCode: res.status });
  return ((await res.json()) as { data?: unknown }).data;
}

interface ExpoTicket {
  status?: string;
  id?: string;
  details?: { error?: string };
}

/**
 * The mobile app. Expo, Google and Apple can read these messages (browser pushes are encrypted), so only the general title
 * goes out: no text with amounts or names. The app opens the page and reads the rest with the renter's own session.
 */
export async function sendToApp(row: PushRow, devices: PushDevice[]): Promise<Array<{ result: SendResult; ticket?: string }>> {
  if (devices.length === 0) return [];
  const target = notificationTarget(row);
  const data = { notificationId: row.notification_id, screen: target?.screen ?? null, id: target?.id ?? null };
  try {
    const tickets = (await expoPost("send", devices.map((d) => ({
      to: d.endpoint, title: row.title.slice(0, 120), body: "Mở Homi để xem chi tiết.", data, sound: "default", priority: "high", channelId: "default", ttl: 24 * 60 * 60,
    })))) as ExpoTicket[] | undefined;
    return devices.map((_, i) => {
      const t = tickets?.[i];
      if (t?.status === "ok") return { result: "sent", ticket: t.id };
      const reason = t?.details?.error ?? "UNKNOWN";
      if (reason === "DeviceNotRegistered") return { result: "gone" };
      console.error("[push] app send failed", reason);
      return { result: reason === "MessageRateExceeded" ? "retry" : "rejected" };
    });
  } catch (error) {
    const status = (error as { statusCode?: number } | null)?.statusCode;
    console.error("[push] app send failed", status ?? "NETWORK");
    return devices.map(() => ({ result: !status || status === 429 || status >= 500 ? "retry" : "rejected" }));
  }
}

/** Receipts of earlier app pushes: finds phones where the app was removed. Best effort, never blocks sending. */
async function removeUninstalledApps(admin: SupabaseClient): Promise<void> {
  const { data, error } = await admin.rpc("take_push_tickets");
  const tickets = (data ?? []) as Array<{ ticket_id: string; device_id: string }>;
  if (error || tickets.length === 0) return;
  try {
    const receipts = (await expoPost("getReceipts", { ids: tickets.map((t) => t.ticket_id) })) as Record<string, ExpoTicket> | undefined;
    const reasonOf = (id: string) => receipts?.[id]?.details?.error;
    const gone = tickets.filter((t) => reasonOf(t.ticket_id) === "DeviceNotRegistered").map((t) => t.device_id);
    const other = new Set(tickets.map((t) => reasonOf(t.ticket_id)).filter((r) => r && r !== "DeviceNotRegistered"));
    if (other.size) console.error("[push] app receipts", [...other].join(", "));
    if (gone.length) await admin.rpc("finish_push_batch", { p_done: [], p_gone: [...new Set(gone)] });
  } catch {
    console.error("[push] app receipts unavailable");
  }
}

const BATCH = 50;
const TIME_BUDGET_MS = 40_000;

/** Sends everything that is waiting. Safe to run several times at once: the database hands each notification to one caller. */
export async function dispatchPush(admin: SupabaseClient, config: PushConfig): Promise<{ sent: number; error: string | null }> {
  const started = Date.now();
  let sent = 0;
  while (Date.now() - started < TIME_BUDGET_MS) {
    const { data, error } = await admin.rpc("claim_push_batch", { p_limit: BATCH });
    if (error) return { sent, error: error.code || "RPC_FAILED" };
    const rows = (data ?? []) as PushRow[];
    if (rows.length === 0) break;
    const done: string[] = [];
    const gone = new Set<string>();
    const tickets: Array<{ ticket: string; device: string }> = [];
    await Promise.all(
      rows.map(async (row) => {
        const payload = pushPayload(row);
        const apps = row.devices.filter(isApp);
        const browsers = row.devices.filter((d) => !isApp(d));
        const [appResults, browserResults] = await Promise.all([sendToApp(row, apps), Promise.all(browsers.map((d) => sendToDevice(config, d, payload)))]);
        appResults.forEach((r, i) => {
          if (r.ticket) tickets.push({ ticket: r.ticket, device: apps[i]!.id });
        });
        const results = [...appResults.map((r) => r.result), ...browserResults];
        [...apps, ...browsers].forEach((d, i) => {
          if (results[i] === "gone") gone.add(d.id);
        });
        const delivered = results.filter((r) => r === "sent").length;
        sent += delivered;
        // try again later only when no device got it and a push service was busy or unreachable
        if (delivered > 0 || !results.includes("retry")) done.push(row.notification_id);
      }),
    );
    const finish = await admin.rpc("finish_push_batch", { p_done: done, p_gone: [...gone] });
    if (finish.error) return { sent, error: finish.error.code || "RPC_FAILED" };
    if (tickets.length) await admin.rpc("save_push_tickets", { p_tickets: tickets });
    if (rows.length < BATCH) break;
  }
  await removeUninstalledApps(admin);
  return { sent, error: null };
}
