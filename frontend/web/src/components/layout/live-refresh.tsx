"use client";

import * as React from "react";
import { useRouter } from "next/navigation";

const EVERY_MS = 2 * 60_000;
const MIN_GAP_MS = 30_000;

/** Not while someone is in the middle of something: an open dialog or menu, or the cursor in a field. */
export function isBusy(doc: Document): boolean {
  if (doc.querySelector('[role="dialog"], [role="alertdialog"], [role="menu"]')) return true;
  const el = doc.activeElement;
  return el instanceof HTMLElement && (el.isContentEditable || el.matches("input, textarea, select"));
}

/**
 * What a colleague changed shows up without pressing reload: the page data is read again when the person comes back to the
 * tab, and every two minutes while it is visible. A hidden tab asks for nothing. Client state (typed text) is kept.
 */
export function LiveRefresh() {
  const router = useRouter();
  React.useEffect(() => {
    let last = Date.now();
    const refresh = () => {
      if (document.visibilityState !== "visible" || !navigator.onLine || Date.now() - last < MIN_GAP_MS || isBusy(document)) return;
      last = Date.now();
      router.refresh();
    };
    const timer = window.setInterval(refresh, EVERY_MS);
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, [router]);
  return null;
}
