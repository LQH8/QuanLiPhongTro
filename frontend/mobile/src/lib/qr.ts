import { env } from "./env";

export type ScanResult =
  | { kind: "room"; token: string; url: string | null }
  | { kind: "vietqr" }
  | { kind: "unknown"; data: string };

const ROOM_TOKEN = /(?:^|\/)r\/([A-Za-z0-9_-]{16,128})(?:[/?#]|$)/;

/** Classify a scanned QR. Room QR codes carry an opaque token (never a room id). */
export function classifyQr(data: string): ScanResult {
  const trimmed = data.trim();
  if (trimmed.startsWith("000201")) return { kind: "vietqr" };
  // SEC-013: an https link counts as a room QR only on OUR web origin; any other host is "unknown" (no
  // "open room page" button for phishing sites that copy the /r/<token> shape).
  if (/^https?:\/\//i.test(trimmed)) {
    let origin: string | null = null;
    try {
      origin = new URL(trimmed).origin;
    } catch {
      origin = null;
    }
    const ours = env.webUrl ? safeOrigin(env.webUrl) : null;
    if (!origin || !ours || origin !== ours) return { kind: "unknown", data: trimmed.slice(0, 200) };
  }
  const match = ROOM_TOKEN.exec(trimmed.replace(/^smarthost:\/\//, "/"));
  if (match?.[1]) {
    const token = match[1];
    // always rebuild the URL from our own origin — never open the scanned string itself
    const url = env.webUrl ? `${env.webUrl.replace(/\/$/, "")}/r/${token}` : null;
    return { kind: "room", token, url };
  }
  return { kind: "unknown", data: trimmed.slice(0, 200) };
}

function safeOrigin(url: string): string | null {
  try {
    return new URL(url).origin;
  } catch {
    return null;
  }
}
