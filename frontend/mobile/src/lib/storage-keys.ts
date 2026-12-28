export const STORAGE_KEYS = {
  onboardingDone: "smarthost.onboarding.v1",
  demoSession: "smarthost.demo-session.v1",
  /** "system" | "reduce" | "full" — in-app "Giảm hiệu ứng chuyển động" setting */
  motionPreference: "smarthost.motion.v1",
  /** Expo push token of this phone while notifications are on */
  pushToken: "homi.push-token.v1",
} as const;
