import { resolveDataMode } from "@smarthost/api-client";

/**
 * Public runtime config. EXPO_PUBLIC_* values are inlined at build time and visible in the app bundle —
 * never put secrets here (only the Supabase URL and the publishable/anon key, which are protected by RLS).
 */
export const env = {
  supabaseUrl: process.env.EXPO_PUBLIC_SUPABASE_URL ?? "",
  supabasePublishableKey: process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "",
  dataMode: resolveDataMode(process.env.EXPO_PUBLIC_DATA_MODE),
  /** Public website origin used to open room pages (/r/<token>). Optional. */
  webUrl: process.env.EXPO_PUBLIC_WEB_URL ?? "",
} as const;

export const isDemoMode = env.dataMode === "demo";
export const isSupabaseConfigured = Boolean(env.supabaseUrl && env.supabasePublishableKey);
