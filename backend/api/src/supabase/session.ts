import type { SupabaseClient } from "@supabase/supabase-js";
import { APP_ROLES, type AppRole, type SessionUser } from "@smarthost/types";

/**
 * Resolve the signed-in user's roles and owner scope from the database (public.current_session_context()).
 * Returns null when not signed in. Never derive roles from client-editable user metadata.
 */
export async function getSessionContext(client: SupabaseClient): Promise<SessionUser | null> {
  const { data, error } = await client.rpc("current_session_context");
  if (error || !data) return null;
  const ctx = data as { user_id: string | null; full_name: string | null; email: string | null; roles: string[] | null; owner_id: string | null };
  if (!ctx.user_id) return null;
  const roles = (ctx.roles ?? []).filter((r): r is AppRole => (APP_ROLES as readonly string[]).includes(r));
  return {
    id: ctx.user_id,
    email: ctx.email,
    fullName: ctx.full_name ?? "",
    roles,
    ownerId: ctx.owner_id,
  };
}
