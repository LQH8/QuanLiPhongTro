"use client";

/**
 * Browser → private `contract-files` bucket at {owner_id}/{contract_id}/{uuid}.{jpg|png|pdf}: the scan of a signed
 * paper copy. Photos are re-encoded on the device (no EXIF/GPS); a PDF goes as is. Storage RLS checks the owner and
 * that the contract belongs to them; record_paper_signature re-checks the path.
 */
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { shrinkPhoto } from "@/lib/photo";

const MAX_BYTES = 10 * 1024 * 1024;
export type ContractFileUpload = { ok: true; path: string } | { ok: false; message: string };

export async function uploadContractScan(ownerId: string, contractId: string, file: File): Promise<ContractFileUpload> {
  if (process.env.NEXT_PUBLIC_DATA_MODE === "demo") return { ok: false, message: "Bản demo chỉ để xem — tệp không được lưu." };
  const isPdf = file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");
  let blob: Blob = file;
  let ext = "pdf";
  if (!isPdf) {
    try {
      ({ blob, ext } = await shrinkPhoto(file));
    } catch (err) {
      return { ok: false, message: err instanceof Error ? err.message : "Không đọc được ảnh." };
    }
  }
  if (blob.size > MAX_BYTES) return { ok: false, message: "Tệp lớn hơn 10 MB." };
  const supabase = createSupabaseBrowserClient();
  if (!supabase) return { ok: false, message: "Hệ thống chưa kết nối cơ sở dữ liệu." };
  const path = `${ownerId}/${contractId}/${crypto.randomUUID()}.${ext === "pdf" ? "pdf" : "jpg"}`;
  const { error } = await supabase.storage
    .from("contract-files")
    .upload(path, blob, { upsert: false, contentType: ext === "pdf" ? "application/pdf" : "image/jpeg" });
  if (error) return { ok: false, message: "Không tải được tệp lên. Kiểm tra mạng rồi thử lại." };
  return { ok: true, path };
}
