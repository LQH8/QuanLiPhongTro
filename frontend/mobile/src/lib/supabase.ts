import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { AppState, Platform } from "react-native";
import { env, isSupabaseConfigured } from "./env";
import { secureSessionStorage } from "./secure-session-storage";

/**
 * Session-bound Supabase client. Every query runs under the signed-in user's JWT, so Postgres RLS
 * limits a tenant to their own room, contract and invoices. Null when the app is not configured.
 */
export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(env.supabaseUrl, env.supabasePublishableKey, {
      auth: {
        storage: secureSessionStorage, // OS keystore, not plaintext AsyncStorage (SEC-016)
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: false,
      },
    })
  : null;

// Refresh tokens only while the app is in the foreground (recommended for React Native).
if (supabase && Platform.OS !== "web") {
  AppState.addEventListener("change", (state) => {
    if (state === "active") void supabase.auth.startAutoRefresh();
    else void supabase.auth.stopAutoRefresh();
  });
}
