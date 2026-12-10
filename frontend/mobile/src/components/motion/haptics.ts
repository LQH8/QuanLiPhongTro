import * as Haptics from "expo-haptics";
import { Platform } from "react-native";

export type HapticKind = "light" | "medium" | "success" | "warning";

const enabled = Platform.OS === "ios" || Platform.OS === "android";

function run(task: () => Promise<void>) {
  if (!enabled) return;
  // fire-and-forget: a missing haptic engine must never break or delay the action
  task().catch(() => undefined);
}

/**
 * Haptic feedback that always accompanies a visible change (never the only signal).
 * light = selection / small toggle, medium = confirm action, success = money confirmed, warning = form error.
 * No-op on web.
 */
export const haptics: Record<HapticKind, () => void> = {
  light: () => run(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)),
  medium: () => run(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)),
  success: () => run(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)),
  warning: () => run(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning)),
};
