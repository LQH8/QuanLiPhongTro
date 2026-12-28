"use client";

import * as React from "react";
import { Camera, X } from "lucide-react";
import { MAINTENANCE_PHOTO_BUCKET, maintenancePhotoPath, MAX_MAINTENANCE_PHOTOS } from "@smarthost/shared";
import { MAX_PHOTO_BYTES, shrinkPhoto } from "@/lib/photo";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

export interface RepairPhoto {
  id: string;
  blob: Blob;
  preview: string;
}

/**
 * Upload on submit, not on pick, so a cancelled form leaves nothing behind. `done` remembers what already went up:
 * sending again after an error does not upload the same photo twice. Storage RLS checks owner and room.
 */
export async function uploadRepairPhotos(ownerId: string, roomId: string, photos: RepairPhoto[], done: Map<string, string>): Promise<string[] | null> {
  const supabase = createSupabaseBrowserClient();
  if (!supabase) return null;
  const paths: string[] = [];
  for (const p of photos) {
    const path = maintenancePhotoPath(ownerId, roomId, p.id);
    if (!done.has(path)) {
      const { error } = await supabase.storage.from(MAINTENANCE_PHOTO_BUCKET).upload(path, p.blob, { upsert: false, contentType: "image/jpeg" });
      if (error) return null;
      done.set(path, p.id);
    }
    paths.push(path);
  }
  return paths;
}

export function RepairPhotoPicker({ photos, onChange, disabled }: { photos: RepairPhoto[]; onChange: (next: RepairPhoto[]) => void; disabled?: boolean }) {
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const urls = React.useRef(new Set<string>());
  React.useEffect(() => {
    const made = urls.current;
    return () => made.forEach((u) => URL.revokeObjectURL(u));
  }, []);

  const add = async (files: File[]) => {
    setBusy(true);
    setError(null);
    const next = [...photos];
    for (const f of files) {
      if (next.length >= MAX_MAINTENANCE_PHOTOS) {
        setError(`Chỉ gửi được ${MAX_MAINTENANCE_PHOTOS} ảnh.`);
        break;
      }
      try {
        const { blob } = await shrinkPhoto(f);
        if (blob.size > MAX_PHOTO_BYTES) throw new Error("Ảnh lớn hơn 5 MB. Chọn ảnh nhỏ hơn.");
        const preview = URL.createObjectURL(blob);
        urls.current.add(preview);
        next.push({ id: crypto.randomUUID(), blob, preview });
      } catch (e) {
        setError(e instanceof Error ? e.message : "Không đọc được ảnh này.");
      }
    }
    onChange(next);
    setBusy(false);
  };

  return (
    <fieldset disabled={disabled}>
      <legend className="mb-2 text-sm font-semibold text-foreground">
        Ảnh sự cố <span className="font-normal text-muted-foreground-subtle">(không bắt buộc, tối đa {MAX_MAINTENANCE_PHOTOS})</span>
      </legend>
      <div className="flex flex-wrap gap-2">
        {photos.map((p, i) => (
          <span key={p.id} className="relative">
            {/* eslint-disable-next-line @next/next/no-img-element -- local preview */}
            <img src={p.preview} alt={`Ảnh ${i + 1} sẽ gửi`} className="size-20 rounded-xl border border-border object-cover" />
            <button
              type="button"
              onClick={() => onChange(photos.filter((x) => x.id !== p.id))}
              aria-label={`Bỏ ảnh ${i + 1}`}
              className="absolute -right-2 -top-2 grid size-8 place-items-center rounded-full border border-border bg-surface shadow-card"
            >
              <X className="size-4" aria-hidden />
            </button>
          </span>
        ))}
        {photos.length < MAX_MAINTENANCE_PHOTOS ? (
          <label className="inline-flex h-20 cursor-pointer items-center gap-2 rounded-xl border-2 border-dashed border-border-strong px-4 text-[14px] font-semibold text-secondary-hover has-focus-visible:border-ring">
            <Camera className="size-5" aria-hidden /> {busy ? "Đang xử lý ảnh…" : "Thêm ảnh"}
            <input
              type="file"
              accept="image/*"
              multiple
              className="sr-only"
              disabled={busy}
              onChange={(e) => {
                const files = [...(e.target.files ?? [])];
                e.target.value = "";
                if (files.length) void add(files);
              }}
            />
          </label>
        ) : null}
      </div>
      {error ? <p role="alert" className="mt-1 text-[13px] text-danger-strong">{error}</p> : null}
    </fieldset>
  );
}
