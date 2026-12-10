export const STORAGE_KEYS = {
  onboardingDone: "smarthost.onboarding.v1",
  demoSession: "smarthost.demo-session.v1",
  /** "system" | "reduce" | "full" — in-app "Giảm hiệu ứng chuyển động" setting */
  motionPreference: "smarthost.motion.v1",
} as const;

/**
 * Supabase Storage bucket for maintenance photos. Object path: `{owner_id}/{room_id}/{uuid}.jpg`.
 * Must match the bucket + storage policies created by backend/supabase/migrations.
 */
export const MAINTENANCE_PHOTO_BUCKET = "maintenance-photos";
