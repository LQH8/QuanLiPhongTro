"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Camera, ImageIcon, Star, X } from "lucide-react";
import { MAX_ROOM_PHOTOS, ROOM_PHOTO_BUCKET, roomPhotoPath } from "@smarthost/shared";
import { FormActions, FormDialog } from "@/components/forms/form-dialog";
import { toastResult } from "@/components/forms/use-action-form";
import { Button, type ButtonProps } from "@/components/ui/button";
import { MAX_PHOTO_BYTES, shrinkPhoto } from "@/lib/photo";
import { safeAction } from "@/lib/safe-action";
import { saveRoomPhotosAction } from "@/lib/server/vacancy-actions";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

export interface RoomPhotosTarget {
  ownerId: string;
  roomId: string;
  code: string;
  /** saved photos, in order; `url` missing = could not be opened right now */
  photos: Array<{ path: string; url?: string }>;
}

type Shot = { path: string; url?: string; blob?: Blob };

export function RoomPhotosDialog({ room, variant = "outline", size = "md" }: { room: RoomPhotosTarget; variant?: ButtonProps["variant"]; size?: ButtonProps["size"] }) {
  const n = room.photos.length;
  return (
    <FormDialog
      triggerLabel={n ? `Ảnh phòng (${n})` : "Thêm ảnh phòng"}
      triggerAriaLabel={`Ảnh phòng ${room.code}, ${n ? `đang có ${n} ảnh` : "chưa có ảnh"}`}
      title={`Ảnh phòng ${room.code}`}
      description="Khách mở link phòng trống sẽ thấy các ảnh này khi phòng đang trống. Đừng chụp người thuê hoặc giấy tờ."
      variant={variant}
      triggerSize={size}
      icon={<ImageIcon />}
    >
      {(close) => <RoomPhotosForm room={room} onDone={close} />}
    </FormDialog>
  );
}

function RoomPhotosForm({ room, onDone }: { room: RoomPhotosTarget; onDone: () => void }) {
  const router = useRouter();
  const [shots, setShots] = React.useState<Shot[]>(room.photos);
  const [error, setError] = React.useState<string | null>(null);
  const [reading, setReading] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const uploaded = React.useRef(new Set<string>()); // a retry does not send the same photo twice
  const previews = React.useRef(new Set<string>());
  React.useEffect(() => {
    const made = previews.current;
    return () => made.forEach((u) => URL.revokeObjectURL(u));
  }, []);

  const add = async (files: File[]) => {
    setReading(true);
    setError(null);
    const next = [...shots];
    for (const f of files) {
      if (next.length >= MAX_ROOM_PHOTOS) {
        setError(`Mỗi phòng tối đa ${MAX_ROOM_PHOTOS} ảnh.`);
        break;
      }
      try {
        const { blob } = await shrinkPhoto(f);
        if (blob.size > MAX_PHOTO_BYTES) throw new Error("Ảnh lớn hơn 5 MB. Chọn ảnh nhỏ hơn.");
        const url = URL.createObjectURL(blob);
        previews.current.add(url);
        next.push({ path: roomPhotoPath(room.ownerId, room.roomId, crypto.randomUUID()), url, blob });
      } catch (e) {
        setError(e instanceof Error ? e.message : "Không đọc được ảnh này.");
      }
    }
    setShots(next);
    setReading(false);
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const bucket = createSupabaseBrowserClient()?.storage.from(ROOM_PHOTO_BUCKET);
      for (const s of shots) {
        if (!s.blob || uploaded.current.has(s.path)) continue;
        const up = await bucket?.upload(s.path, s.blob, { upsert: false, contentType: "image/jpeg" });
        if (!up || up.error) {
          setError(bucket ? "Chưa tải được ảnh lên. Kiểm tra mạng rồi bấm Lưu ảnh lần nữa." : "Bản xem thử không lưu được ảnh.");
          return;
        }
        uploaded.current.add(s.path);
      }
      const paths = shots.map((s) => s.path);
      if (!toastResult(await safeAction(saveRoomPhotosAction({ roomId: room.roomId, paths })), "Đã lưu ảnh phòng")) return;
      // the room no longer points at these: a failed clean-up leaves a file nobody but the landlord can open
      const dropped = [...room.photos.map((p) => p.path), ...uploaded.current].filter((p) => !paths.includes(p));
      if (dropped.length) await bucket?.remove(dropped).catch(() => undefined);
      onDone();
      router.refresh();
    } catch {
      setError("Mất kết nối. Kiểm tra mạng rồi bấm Lưu ảnh lần nữa.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={save}>
      <fieldset disabled={saving}>
        <legend className="sr-only">Ảnh của phòng {room.code}</legend>
        {shots.length ? (
          <ul className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
            {shots.map((s, i) => (
              <li key={s.path} className="relative">
                {s.url ? (
                  // eslint-disable-next-line @next/next/no-img-element -- local preview or signed URL
                  <img src={s.url} alt={`Ảnh ${i + 1} của phòng ${room.code}`} className="aspect-4/3 w-full rounded-xl border border-border object-cover" />
                ) : (
                  <p className="grid aspect-4/3 place-items-center rounded-xl border border-border bg-surface-muted px-2 text-center text-[13px]">Chưa mở được ảnh {i + 1}</p>
                )}
                <button
                  type="button"
                  onClick={() => setShots(shots.filter((x) => x.path !== s.path))}
                  aria-label={`Bỏ ảnh ${i + 1}`}
                  className="absolute -right-2 -top-2 grid size-9 place-items-center rounded-full border border-border bg-surface shadow-card"
                >
                  <X className="size-4" aria-hidden />
                </button>
                {i === 0 ? (
                  <p className="mt-1 flex min-h-9 items-center gap-1 text-[14px] font-semibold">
                    <Star className="size-4 text-brand-strong" aria-hidden /> Ảnh bìa
                  </p>
                ) : (
                  <Button type="button" variant="ghost" size="sm" className="mt-1" aria-label={`Đặt ảnh ${i + 1} làm ảnh bìa`} onClick={() => setShots([s, ...shots.filter((x) => x.path !== s.path)])}>
                    Đặt làm bìa
                  </Button>
                )}
              </li>
            ))}
          </ul>
        ) : null}
        {shots.length < MAX_ROOM_PHOTOS ? (
          <label className="flex min-h-20 cursor-pointer items-center justify-center gap-2 rounded-xl border-2 border-dashed border-border-strong px-4 text-[15px] font-semibold text-secondary-hover has-focus-visible:border-ring">
            <Camera className="size-5" aria-hidden /> {reading ? "Đang xử lý ảnh…" : `Chọn ảnh (${shots.length}/${MAX_ROOM_PHOTOS})`}
            <input
              type="file"
              accept="image/*"
              multiple
              className="sr-only"
              disabled={reading}
              onChange={(e) => {
                const files = [...(e.target.files ?? [])];
                e.target.value = "";
                if (files.length) void add(files);
              }}
            />
          </label>
        ) : null}
        {error ? <p role="alert" className="mt-2 text-[14px] text-danger-strong">{error}</p> : null}
      </fieldset>
      <FormActions pending={saving || reading} submitLabel="Lưu ảnh" onCancel={onDone} />
    </form>
  );
}
