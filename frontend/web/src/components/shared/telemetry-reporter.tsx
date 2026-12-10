"use client";

import { Suspense, useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { createEventBuffer, type BufferedEvent, type SendResult } from "@smarthost/shared";

/**
 * Low-volume client telemetry (docs/LOGGING_ARCHITECTURE.md §4): page views and unhandled errors only —
 * no render/heartbeat noise. Batched (20 events or 10 s), retried with backoff + jitter, bounded queue,
 * flushed with sendBeacon when the page is hidden. Never sends form values, tokens or personal data.
 */
const ENDPOINT = "/api/telemetry";
const MAX_ERRORS_PER_PAGE = 5;

async function send(events: BufferedEvent[]): Promise<SendResult> {
  try {
    const res = await fetch(ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ events }),
      keepalive: true,
    });
    if (res.ok) return { ok: true };
    const retryAfter = Number(res.headers.get("Retry-After"));
    const retryable = res.status === 429 || res.status >= 500;
    return { ok: false, retryable, ...(retryAfter > 0 ? { retryAfterMs: retryAfter * 1000 } : {}) };
  } catch {
    return { ok: false, retryable: true }; // offline: keep events, retry later
  }
}

let buffer: ReturnType<typeof createEventBuffer> | null = null;
function getBuffer() {
  buffer ??= createEventBuffer({ send, newId: () => crypto.randomUUID(), maxBatch: 20, flushIntervalMs: 10_000, maxQueue: 200 });
  return buffer;
}

/**
 * usePathname() reads request-time URL data; with Cache Components it must sit inside <Suspense> or prerendering
 * of dynamic routes fails ("URL data … outside of <Suspense>"). Renders nothing either way.
 */
export function TelemetryReporter() {
  return (
    <Suspense fallback={null}>
      <TelemetryReporterInner />
    </Suspense>
  );
}

function TelemetryReporterInner() {
  const pathname = usePathname();
  const errorsThisPage = useRef(0);

  useEffect(() => {
    errorsThisPage.current = 0;
    // pathname only — never query strings (they can contain search terms / ids)
    getBuffer().track("page_view", { path: pathname });
  }, [pathname]);

  useEffect(() => {
    const seen = new Set<string>();
    const report = (kind: string, message: string) => {
      const key = `${kind}:${message}`;
      if (seen.has(key) || errorsThisPage.current >= MAX_ERRORS_PER_PAGE) return;
      seen.add(key);
      errorsThisPage.current += 1;
      getBuffer().track("client_error", { kind, message: message.slice(0, 300), path: window.location.pathname });
    };
    const onError = (e: ErrorEvent) => report("error", e.message || "unknown");
    const onRejection = (e: PromiseRejectionEvent) => report("unhandledrejection", String((e.reason as Error)?.message ?? e.reason));
    const onHide = () => {
      if (document.visibilityState !== "hidden") return;
      const events = getBuffer().drain();
      if (events.length && !navigator.sendBeacon(ENDPOINT, new Blob([JSON.stringify({ events })], { type: "application/json" }))) {
        events.forEach((e) => getBuffer().track(e.type, e.props)); // beacon refused: requeue (new ids are fine — not yet sent)
      }
    };
    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onRejection);
    document.addEventListener("visibilitychange", onHide);
    return () => {
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onRejection);
      document.removeEventListener("visibilitychange", onHide);
    };
  }, []);

  return null;
}
