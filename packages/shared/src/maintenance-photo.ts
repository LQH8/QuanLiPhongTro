/** Repair photos: private bucket `maintenance-photos`, `{owner_id}/{room_id}/{file}` (storage RLS keys on both segments). */
export const MAINTENANCE_PHOTO_BUCKET = "maintenance-photos";
export const MAX_MAINTENANCE_PHOTOS = 3;

export function maintenancePhotoPath(ownerId: string, roomId: string, id: string, ext: "jpg" | "png" | "webp" = "jpg"): string {
  return `${ownerId}/${roomId}/${id}.${ext}`;
}
