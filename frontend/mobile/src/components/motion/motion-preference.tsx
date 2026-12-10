import AsyncStorage from "@react-native-async-storage/async-storage";
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { AccessibilityInfo } from "react-native";
import { useReducedMotion } from "react-native-reanimated";
import { STORAGE_KEYS } from "@/lib/storage-keys";

/**
 * In-app setting "Giảm hiệu ứng chuyển động":
 *  - system  follow the OS Reduce Motion switch (default)
 *  - reduce  always reduce: movement becomes a plain fade or the static end state
 *  - full    always play the full motion, even if the OS switch is on
 */
export type MotionPreference = "system" | "reduce" | "full";

export const MOTION_PREFERENCES: readonly MotionPreference[] = ["system", "reduce", "full"];

export interface MotionState {
  preference: MotionPreference;
  setPreference: (next: MotionPreference) => void;
  /** OS Reduce Motion switch. */
  systemReduced: boolean;
  /** Effective: true → no movement (fades only / static end state, loops stopped). */
  reduced: boolean;
}

const MotionContext = createContext<MotionState | null>(null);

function isPreference(v: unknown): v is MotionPreference {
  return v === "system" || v === "reduce" || v === "full";
}

/** OS Reduce Motion: Reanimated's value at start-up, then kept live by the accessibility listener. */
function useSystemReducedMotion(): boolean {
  const atStart = useReducedMotion();
  const [reduced, setReduced] = useState(atStart);
  useEffect(() => {
    let alive = true;
    void AccessibilityInfo.isReduceMotionEnabled()
      .then((v) => {
        if (alive) setReduced(v);
      })
      .catch(() => undefined);
    const sub = AccessibilityInfo.addEventListener("reduceMotionChanged", setReduced);
    return () => {
      alive = false;
      sub.remove();
    };
  }, []);
  return reduced;
}

export function MotionPreferenceProvider({ children }: { children: ReactNode }) {
  const systemReduced = useSystemReducedMotion();
  const [preference, setPref] = useState<MotionPreference>("system");

  useEffect(() => {
    let alive = true;
    AsyncStorage.getItem(STORAGE_KEYS.motionPreference)
      .then((v) => {
        if (alive && isPreference(v)) setPref(v);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  const value = useMemo<MotionState>(
    () => ({
      preference,
      systemReduced,
      reduced: preference === "reduce" || (preference === "system" && systemReduced),
      setPreference: (next) => {
        setPref(next);
        void AsyncStorage.setItem(STORAGE_KEYS.motionPreference, next).catch(() => undefined);
      },
    }),
    [preference, systemReduced],
  );

  return <MotionContext.Provider value={value}>{children}</MotionContext.Provider>;
}

/** Motion preference + effective reduced flag. Outside the provider it follows the OS switch. */
export function useMotion(): MotionState {
  const ctx = useContext(MotionContext);
  // cheap synchronous read; only the provider subscribes to live changes
  const systemReduced = useReducedMotion();
  return (
    ctx ?? {
      preference: "system",
      systemReduced,
      reduced: systemReduced,
      setPreference: () => undefined,
    }
  );
}
