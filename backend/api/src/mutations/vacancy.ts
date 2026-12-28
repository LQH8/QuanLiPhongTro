/** Public vacancy link + viewing requests (20261229000100). Visitors are anonymous: they only ever reach the two RPCs. */
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  LISTING_SLUG,
  propertyListingSchema,
  roomPhotosSchema,
  viewingRequestSchema,
  viewingStatusSchema,
  type PropertyListingInput,
  type RoomPhotosInput,
  type ViewingRequestInput,
  type ViewingStatusInput,
} from "@smarthost/schemas";
import type { ActionResult, PropertyListing, PublicListing, ViewingRequest } from "@smarthost/types";
import { isRoomPhotoPath } from "@smarthost/shared";
import type { z } from "zod";
import { fail, fromPostgrestError, isSchemaMissing, ok } from "../errors";

const missing = () => fail("NOT_CONFIGURED", "Cơ sở dữ liệu chưa có bản cập nhật link phòng trống. Liên hệ quản trị.");
const dbError = (e: { code?: string; message?: string }) => (isSchemaMissing(e) ? missing() : fromPostgrestError(e));
const invalid = (issues: z.core.$ZodIssue[]) => fail("VALIDATION_ERROR", issues[0]?.message ?? "Dữ liệu chưa hợp lệ.");

export async function savePropertyListing(c: SupabaseClient, input: PropertyListingInput): Promise<ActionResult<{ slug: string }>> {
  const p = propertyListingSchema.safeParse(input);
  if (!p.success) return invalid(p.error.issues);
  const r = await c.rpc("save_property_listing", { p_property_id: p.data.propertyId, p_active: p.data.active, p_phone: p.data.phone, p_intro: p.data.intro });
  return r.error ? dbError(r.error) : ok({ slug: String(r.data) });
}

/** The photos of one room, in order (first = cover). Files are uploaded first by the browser; storage RLS checked them. */
export async function saveRoomPhotos(c: SupabaseClient, ownerId: string, input: RoomPhotosInput): Promise<ActionResult<{ id: string }>> {
  const p = roomPhotosSchema.safeParse(input);
  if (!p.success) return invalid(p.error.issues);
  const { roomId, paths } = p.data;
  if (new Set(paths).size !== paths.length || paths.some((x) => !isRoomPhotoPath(x, ownerId, roomId))) return fail("VALIDATION_ERROR", "Ảnh không thuộc phòng này.");
  const r = await c.from("rooms").update({ photo_paths: paths }).eq("owner_id", ownerId).eq("id", roomId).select("id").maybeSingle();
  if (r.error) return dbError(r.error);
  return r.data ? ok({ id: roomId }) : fail("NOT_FOUND", "Không tìm thấy phòng hoặc bạn không có quyền.");
}

export async function getPublicListing(c: SupabaseClient, slug: string): Promise<ActionResult<PublicListing | null>> {
  if (!LISTING_SLUG.test(slug)) return ok(null);
  const r = await c.rpc("get_public_listing", { p_slug: slug });
  if (r.error) return dbError(r.error);
  return ok((r.data as PublicListing | null) ?? null);
}

export async function requestViewing(c: SupabaseClient, input: ViewingRequestInput): Promise<ActionResult<null>> {
  const p = viewingRequestSchema.safeParse(input);
  if (!p.success) return invalid(p.error.issues);
  const d = p.data;
  const r = await c.rpc("request_viewing", {
    p_slug: d.slug,
    p_room_id: d.roomId,
    p_name: d.name,
    p_phone: d.phone,
    p_preferred_at: `${d.preferredAt}:00+07:00`,
    p_note: d.note,
    p_consent: d.consent,
  });
  return r.error ? dbError(r.error) : ok(null);
}

export async function updateViewingStatus(c: SupabaseClient, ownerId: string, input: ViewingStatusInput): Promise<ActionResult<{ id: string }>> {
  const p = viewingStatusSchema.safeParse(input);
  if (!p.success) return invalid(p.error.issues);
  const r = await c.from("viewing_requests").update({ status: p.data.status }).eq("owner_id", ownerId).eq("id", p.data.id).select("id").maybeSingle();
  if (r.error) return dbError(r.error);
  return r.data ? ok({ id: p.data.id }) : fail("NOT_FOUND", "Không tìm thấy lịch hẹn.");
}

/** Links and the newest requests of one landlord. `null` = this database does not have the feature yet. */
export async function listVacancy(
  c: SupabaseClient,
  ownerId: string,
): Promise<ActionResult<{ listings: PropertyListing[]; requests: ViewingRequest[] } | null>> {
  const [l, v] = await Promise.all([
    c.from("property_listings").select("*").eq("owner_id", ownerId).order("created_at"),
    c.from("viewing_requests").select("*").eq("owner_id", ownerId).order("created_at", { ascending: false }).limit(100),
  ]);
  const error = l.error ?? v.error;
  if (error) return isSchemaMissing(error) ? ok(null) : fromPostgrestError(error);
  return ok({ listings: (l.data ?? []) as PropertyListing[], requests: (v.data ?? []) as ViewingRequest[] });
}
