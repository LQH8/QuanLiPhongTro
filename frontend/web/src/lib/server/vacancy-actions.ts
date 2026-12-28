"use server";

/** Vacancy link: the landlord's switch + request status, and the anonymous "hẹn xem phòng" form. */
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { fail, mutations } from "@smarthost/api-client";
import { propertyListingSchema, roomPhotosSchema, viewingRequestSchema, viewingStatusSchema } from "@smarthost/schemas";
import type { ActionResult } from "@smarthost/types";
import { isDemoMode } from "@/lib/env";
import { RATE_LIMITS, rateLimitAll } from "@/lib/observability/rate-limit";
import { clientIpFrom } from "@/lib/observability/request-context";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { guardedAction, requireOwnerId, zodFieldErrors } from "./action";

const PAGE = "/dashboard/vacancy";
const refresh = <T,>(r: ActionResult<T>) => {
  if (r.ok) revalidatePath(PAGE);
  return r;
};

export async function savePropertyListingAction(input: unknown): Promise<ActionResult<{ slug: string }>> {
  return guardedAction({ capability: "property.manage", schema: propertyListingSchema, input }, async ({ user, supabase }, raw) => {
    requireOwnerId(user);
    return refresh(await mutations.savePropertyListing(supabase, raw));
  });
}

export async function updateViewingStatusAction(input: unknown): Promise<ActionResult<{ id: string }>> {
  return guardedAction({ capability: "property.manage", schema: viewingStatusSchema, input }, async ({ user, supabase }, raw) =>
    refresh(await mutations.updateViewingStatus(supabase, requireOwnerId(user), raw)),
  );
}

export async function saveRoomPhotosAction(input: unknown): Promise<ActionResult<{ id: string }>> {
  return guardedAction({ capability: "room.manage", schema: roomPhotosSchema, input }, async ({ user, supabase }, raw) => {
    const r = refresh(await mutations.saveRoomPhotos(supabase, requireOwnerId(user), raw));
    if (r.ok) revalidatePath(`/dashboard/rooms/${r.data.id}`);
    return r;
  });
}

/** Anonymous on purpose. The database re-checks everything and holds the per-phone and per-link limits. */
export async function requestViewingAction(input: unknown): Promise<ActionResult<null>> {
  const parsed = viewingRequestSchema.safeParse(input);
  if (!parsed.success) return fail("VALIDATION_ERROR", "Kiểm tra lại các ô được đánh dấu.", zodFieldErrors(parsed.error));
  if (isDemoMode()) return fail("DEMO_READ_ONLY", "Đây là trang mẫu, lịch hẹn không được gửi đi.");
  const rl = await rateLimitAll([[RATE_LIMITS.viewingPerIp, clientIpFrom(await headers())]]);
  if (!rl.allowed) return fail("RATE_LIMITED", "Bạn gửi hơi nhiều yêu cầu. Gọi trực tiếp cho chủ nhà nhé.");
  const supabase = await createSupabaseServerClient();
  if (!supabase) return fail("NOT_CONFIGURED", "Hệ thống chưa kết nối cơ sở dữ liệu.");
  return mutations.requestViewing(supabase, input as Parameters<typeof mutations.requestViewing>[1]);
}
