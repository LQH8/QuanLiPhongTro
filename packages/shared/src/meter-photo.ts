/**
 * Meter photos live in the private `meter-photos` bucket at `{owner_id}/meter/{room_id}/{period}/{uuid}.{ext}`.
 * Storage RLS keys on the first segment (owner); the server additionally checks the whole shape so a reading can
 * only point at a photo of the session owner, for that room and period.
 */
export const METER_PHOTO_BUCKET = "meter-photos";
export const METER_PHOTO_EXTS = ["jpg", "png", "webp", "heic"] as const;
export type MeterPhotoExt = (typeof METER_PHOTO_EXTS)[number];

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export function meterPhotoPath(ownerId: string, roomId: string, period: string, id: string, ext: MeterPhotoExt): string {
  return `${ownerId}/meter/${roomId}/${period}/${id}.${ext}`;
}

export function isMeterPhotoPath(path: string, ownerId: string, roomId: string, period: string): boolean {
  const re = new RegExp(`^${escape(ownerId)}/meter/${escape(roomId)}/${escape(period)}/${UUID}\\.(${METER_PHOTO_EXTS.join("|")})$`);
  return re.test(path);
}

export function meterPhotoMime(path: string): string {
  const ext = path.split(".").pop();
  return ext === "png" ? "image/png" : ext === "webp" ? "image/webp" : ext === "heic" ? "image/heic" : "image/jpeg";
}
