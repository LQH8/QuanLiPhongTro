import { useMutation, useQueryClient } from "@tanstack/react-query";
import { mutations } from "@smarthost/api-client";
import type { MaintenanceRequestInput } from "@smarthost/schemas";
import { MAINTENANCE_PHOTO_BUCKET, maintenancePhotoPath } from "@smarthost/shared";
import type { ActionResult } from "@smarthost/types";
import { isDemoMode } from "@/lib/env";
import { demoReadOnly } from "@/lib/result";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/providers/auth-provider";

export interface LocalPhoto {
  uri: string;
  mimeType: string;
}

/** Unique (not secret) file name — storage policies, not the name, protect the object. */
function randomId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

async function uploadPhotos(ownerId: string, roomId: string, photos: LocalPhoto[]): Promise<string[]> {
  if (!supabase || photos.length === 0) return [];
  const paths: string[] = [];
  for (const photo of photos) {
    const ext = photo.mimeType === "image/png" ? "png" : photo.mimeType === "image/webp" ? "webp" : "jpg";
    const path = maintenancePhotoPath(ownerId, roomId, randomId(), ext);
    const body = await (await fetch(photo.uri)).arrayBuffer();
    const { error } = await supabase.storage.from(MAINTENANCE_PHOTO_BUCKET).upload(path, body, { contentType: photo.mimeType, upsert: false });
    if (error) throw new Error("UPLOAD_FAILED");
    paths.push(path);
  }
  return paths;
}

/** Create a maintenance request (tenant). Demo mode never pretends to save. */
export function useCreateMaintenanceRequest() {
  const qc = useQueryClient();
  const { user } = useAuth();
  return useMutation({
    mutationFn: async (args: { input: MaintenanceRequestInput; ownerId: string; photos: LocalPhoto[] }): Promise<ActionResult<{ id: string }>> => {
      if (isDemoMode) return demoReadOnly();
      if (!supabase) return { ok: false, error: { code: "NOT_CONFIGURED", message: "Ứng dụng chưa được cấu hình máy chủ." } };
      let photoPaths: string[] = [];
      try {
        photoPaths = await uploadPhotos(args.ownerId, args.input.roomId, args.photos);
      } catch {
        return { ok: false, error: { code: "EXTERNAL_SERVICE_ERROR", message: "Không tải được ảnh lên. Vui lòng thử lại hoặc gửi không kèm ảnh." } };
      }
      return mutations.createMaintenanceRequest(supabase, { ...args.input, photoPaths });
    },
    onSuccess: (res) => {
      if (res.ok) void qc.invalidateQueries({ queryKey: ["tenant", user?.id] });
    },
  });
}

export function useMarkNotificationRead() {
  const qc = useQueryClient();
  const { user } = useAuth();
  return useMutation({
    mutationFn: async (notificationId: string): Promise<ActionResult<{ id: string }>> => {
      if (isDemoMode) return demoReadOnly();
      if (!supabase) return { ok: false, error: { code: "NOT_CONFIGURED", message: "Ứng dụng chưa được cấu hình máy chủ." } };
      return mutations.markNotificationRead(supabase, notificationId);
    },
    onSuccess: (res) => {
      if (res.ok) void qc.invalidateQueries({ queryKey: ["tenant", user?.id, "notifications"] });
    },
  });
}
