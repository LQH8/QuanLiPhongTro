"use client";

/**
 * Browser → private `meter-photos` bucket at {owner_id}/meter/{room_id}/{period}/{uuid}.{ext} (storage RLS: the
 * session must have access to that owner; the server re-checks the full path before reading or saving it).
 */
import { METER_PHOTO_BUCKET, meterPhotoMime, meterPhotoPath, type MeterPhotoExt } from "@smarthost/shared";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { MAX_PHOTO_BYTES } from "@/lib/photo";

export type MeterUploadResult = { ok: true; path: string } | { ok: false; message: string };

export async function uploadMeterPhoto(ownerId: string, roomId: string, period: string, blob: Blob, ext: string): Promise<MeterUploadResult> {
  if (process.env.NEXT_PUBLIC_DATA_MODE === "demo") return { ok: false, message: "Bản demo chỉ để xem — ảnh không được lưu." };
  if (blob.size > MAX_PHOTO_BYTES) return { ok: false, message: "Ảnh lớn hơn 5 MB. Chụp lại với chất lượng thấp hơn." };
  const supabase = createSupabaseBrowserClient();
  if (!supabase) return { ok: false, message: "Hệ thống chưa kết nối cơ sở dữ liệu." };
  const safeExt: MeterPhotoExt = ext === "png" || ext === "webp" || ext === "heic" ? ext : "jpg";
  const path = meterPhotoPath(ownerId, roomId, period, crypto.randomUUID(), safeExt);
  const { error } = await supabase.storage.from(METER_PHOTO_BUCKET).upload(path, blob, { upsert: false, contentType: meterPhotoMime(path) });
  if (error) return { ok: false, message: "Không tải được ảnh lên. Kiểm tra mạng rồi thử lại." };
  return { ok: true, path };
}
