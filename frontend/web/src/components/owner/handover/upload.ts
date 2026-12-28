"use client";

/**
 * Browser → private `handover-files` bucket. Storage RLS (can_write_handover_object) only accepts files of the
 * session owner, into a report that is still a draft: {owner_id}/{report_id}/{uuid}.{ext}.
 * Photos are shrunk on the device first (≤ 1600 px, JPEG) so a phone photo stays well under the 5 MB bucket limit.
 */
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

const BUCKET = "handover-files";
const MAX_BYTES = 5 * 1024 * 1024;

export { shrinkPhoto } from "@/lib/photo";

export type UploadResult = { ok: true; path: string } | { ok: false; message: string };

export async function uploadHandoverFile(ownerId: string, reportId: string, blob: Blob, ext: string): Promise<UploadResult> {
  if (process.env.NEXT_PUBLIC_DATA_MODE === "demo") return { ok: false, message: "Bản demo chỉ để xem — ảnh không được lưu." };
  if (blob.size > MAX_BYTES) return { ok: false, message: "Ảnh lớn hơn 5 MB. Chụp lại với chất lượng thấp hơn." };
  const supabase = createSupabaseBrowserClient();
  if (!supabase) return { ok: false, message: "Hệ thống chưa kết nối cơ sở dữ liệu." };
  const path = `${ownerId}/${reportId}/${crypto.randomUUID()}.${ext}`;
  const contentType = ext === "png" ? "image/png" : ext === "webp" ? "image/webp" : ext === "heic" ? "image/heic" : "image/jpeg";
  const { error } = await supabase.storage.from(BUCKET).upload(path, blob, { upsert: false, contentType });
  if (error) return { ok: false, message: "Không tải được ảnh lên. Kiểm tra mạng rồi thử lại." };
  return { ok: true, path };
}
