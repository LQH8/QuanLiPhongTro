import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { sendNotification } from "web-push";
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
  p256dh: string;
  auth: string;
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
  const area = n.owner_id === n.recipient_user_id || n.type.startsWith("employee") || n.type === "maintenance_assigned" ? "dashboard" : "portal";
  return {
    title: n.title.slice(0, 120),
    body: n.body.slice(0, 400),
    url: notificationHref(area, n) ?? (area === "dashboard" ? "/dashboard" : "/portal/notifications"),
    tag: n.notification_id,
  };
}

export type SendResult = "sent" | "gone" | "retry" | "rejected";

export async function sendToDevice(config: PushConfig, device: Omit<PushDevice, "id">, payload: PushPayload): Promise<SendResult> {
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
    await Promise.all(
      rows.map(async (row) => {
        const payload = pushPayload(row);
        const results = await Promise.all(row.devices.map((d) => sendToDevice(config, d, payload)));
        results.forEach((r, i) => {
          if (r === "gone") gone.add(row.devices[i]!.id);
        });
        const delivered = results.filter((r) => r === "sent").length;
        sent += delivered;
        // try again later only when no device got it and a push service was busy or unreachable
        if (delivered > 0 || !results.includes("retry")) done.push(row.notification_id);
      }),
    );
    const finish = await admin.rpc("finish_push_batch", { p_done: done, p_gone: [...gone] });
    if (finish.error) return { sent, error: finish.error.code || "RPC_FAILED" };
    if (rows.length < BATCH) break;
  }
  return { sent, error: null };
}
