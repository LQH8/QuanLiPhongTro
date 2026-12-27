import "server-only";
import { ROOM_PHOTO_BUCKET } from "@smarthost/shared";
import { isDemoMode } from "@/lib/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const TTL_SECONDS = 3600;
const BATCH = 200;

/**
 * Short-lived links for room photos. Signed with the reader's own session (a visitor of the public link has none), so
 * storage RLS decides what opens: a photo of a rented room or a switched-off link is missing from the result.
 */
export async function roomPhotoUrls(paths: ReadonlyArray<string>): Promise<Record<string, string>> {
  const all = [...new Set(paths)];
  const out: Record<string, string> = {};
  if (!all.length || isDemoMode()) return out;
  const supabase = await createSupabaseServerClient();
  if (!supabase) return out;
  for (let i = 0; i < all.length; i += BATCH) {
    const { data } = await supabase.storage.from(ROOM_PHOTO_BUCKET).createSignedUrls(all.slice(i, i + BATCH), TTL_SECONDS);
    for (const s of data ?? []) if (s.path && s.signedUrl && !s.error) out[s.path] = s.signedUrl;
  }
  return out;
}
