import "server-only";
import { cookies } from "next/headers";
import type { SupabaseClient } from "@supabase/supabase-js";

/** Which push device this browser is, so signing out (on any page) also stops its notifications. */
const PUSH_COOKIE = "homi_push";

export async function rememberPushDevice(id: string): Promise<void> {
  (await cookies()).set(PUSH_COOKIE, id, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 400 * 24 * 60 * 60 });
}

/** Call while still signed in: RLS lets people delete only their own devices. */
export async function forgetPushDevice(supabase: SupabaseClient | null): Promise<void> {
  const jar = await cookies();
  const id = jar.get(PUSH_COOKIE)?.value;
  if (!id) return;
  jar.delete(PUSH_COOKIE);
  const { error } = (await supabase?.from("push_subscriptions").delete().eq("id", id)) ?? { error: null };
  if (error) console.error("[push] forget device failed", error.code);
}
