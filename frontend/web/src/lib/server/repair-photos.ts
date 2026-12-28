import "server-only";
import { MAINTENANCE_PHOTO_BUCKET } from "@smarthost/shared";
import { isDemoMode } from "@/lib/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const TTL_SECONDS = 600;
const MAX_PHOTOS = 200;

/**
 * Short-lived links for the photos of the repairs on this page. Signed with the reader's own session, so storage RLS
 * decides what they may open; a photo that cannot be signed is simply missing from the result.
 */
export async function repairPhotoUrls(requests: ReadonlyArray<{ photo_paths: string[] }>): Promise<Record<string, string>> {
  const paths = [...new Set(requests.flatMap((r) => r.photo_paths ?? []))].slice(0, MAX_PHOTOS);
  if (!paths.length || isDemoMode()) return {};
  const supabase = await createSupabaseServerClient();
  const signed = await supabase?.storage.from(MAINTENANCE_PHOTO_BUCKET).createSignedUrls(paths, TTL_SECONDS);
  const out: Record<string, string> = {};
  for (const s of signed?.data ?? []) if (s.path && s.signedUrl && !s.error) out[s.path] = s.signedUrl;
  return out;
}
