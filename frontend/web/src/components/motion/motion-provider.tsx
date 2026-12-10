"use client";

import * as React from "react";
import { MotionConfig } from "motion/react";
import { MOTION_STORAGE_KEY, type MotionPreference } from "@/lib/motion";

/**
 * Applies the "Giảm hiệu ứng chuyển động" preference (Cài đặt › Giao diện) everywhere:
 *  - html[data-motion] drives the CSS rules in globals.css (keyframes, transitions, view transitions)
 *  - MotionConfig drives components built with the `motion` library
 * "system" follows the OS (prefers-reduced-motion). The inline script in app/layout.tsx sets the attribute
 * before first paint, so there is no flash of motion for users who turned it off.
 */
const CHANGE_EVENT = "homi-motion-change";

function read(): MotionPreference {
  try {
    const v = localStorage.getItem(MOTION_STORAGE_KEY);
    return v === "reduce" || v === "full" ? v : "system";
  } catch {
    return "system";
  }
}

function subscribe(onChange: () => void) {
  const onStorage = (e: StorageEvent) => {
    if (e.key === MOTION_STORAGE_KEY) onChange();
  };
  window.addEventListener("storage", onStorage);
  window.addEventListener(CHANGE_EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(CHANGE_EVENT, onChange);
  };
}

function write(p: MotionPreference) {
  try {
    if (p === "system") localStorage.removeItem(MOTION_STORAGE_KEY);
    else localStorage.setItem(MOTION_STORAGE_KEY, p);
  } catch {}
  if (p === "system") delete document.documentElement.dataset.motion;
  else document.documentElement.dataset.motion = p;
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

const MotionPreferenceContext = React.createContext<{
  preference: MotionPreference;
  setPreference: (p: MotionPreference) => void;
}>({ preference: "system", setPreference: () => {} });

export function MotionProvider({ children }: { children: React.ReactNode }) {
  const preference = React.useSyncExternalStore(subscribe, read, () => "system" as const);
  const value = React.useMemo(() => ({ preference, setPreference: write }), [preference]);
  return (
    <MotionPreferenceContext value={value}>
      <MotionConfig reducedMotion={preference === "reduce" ? "always" : preference === "full" ? "never" : "user"}>
        {children}
      </MotionConfig>
    </MotionPreferenceContext>
  );
}

export function useMotionPreference() {
  return React.use(MotionPreferenceContext);
}
