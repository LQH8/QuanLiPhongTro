"use client";

/**
 * Photos taken on the owner's phone are shrunk on the device before upload (≤ 1600 px, JPEG 0.82): a phone photo stays
 * well under the 5 MB bucket limit, and re-encoding through a canvas drops EXIF metadata (GPS position included).
 */
const MAX_SIDE = 1600;
export const MAX_PHOTO_BYTES = 5 * 1024 * 1024;

/** The browser could not decode the photo (HEIC on most desktops/Android browsers). Its message is shown as is. */
export class PhotoUnreadableError extends Error {
  constructor() {
    super("Trình duyệt chưa đọc được định dạng ảnh này (thường là HEIC). Chụp trực tiếp bằng camera hoặc chọn ảnh JPEG/PNG.");
    this.name = "PhotoUnreadableError";
  }
}

/**
 * Downscale and re-encode to JPEG. A photo the browser cannot decode is refused rather than uploaded as it is: the
 * original would keep its EXIF block, GPS position included.
 */
export async function shrinkPhoto(file: File): Promise<{ blob: Blob; ext: string }> {
  let blob: Blob | null = null;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.82));
  } catch {
    blob = null;
  }
  if (!blob) throw new PhotoUnreadableError();
  return { blob, ext: "jpg" };
}
