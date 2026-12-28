/** Room photos for the public vacancy link: private bucket `room-photos`, `{owner_id}/{room_id}/{uuid}.jpg`. */
export const ROOM_PHOTO_BUCKET = "room-photos";
/** same limit as the check on rooms.photo_paths */
export const MAX_ROOM_PHOTOS = 6;

export function roomPhotoPath(ownerId: string, roomId: string, id: string): string {
  return `${ownerId}/${roomId}/${id}.jpg`;
}

export function isRoomPhotoPath(path: string, ownerId: string, roomId: string): boolean {
  const prefix = `${ownerId}/${roomId}/`;
  return path.startsWith(prefix) && /^[0-9a-f-]{36}\.jpg$/.test(path.slice(prefix.length));
}
