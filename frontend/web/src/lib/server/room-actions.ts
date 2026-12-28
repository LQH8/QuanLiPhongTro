"use server";

/**
 * Tạo nhiều phòng + thiết bị bàn giao. Writes: authenticate → capability → Zod → demo refusal → RLS client
 * (guardedAction); the DB function / RLS re-check role, owner and scope. ownerId always comes from the session.
 */
import { revalidatePath } from "next/cache";
import { mutations } from "@smarthost/api-client";
import {
  roomAssetConditionSchema,
  roomAssetCreateSchema,
  roomAssetDeleteSchema,
  roomAssetListSchema,
  roomAssetUpdateSchema,
  roomBatchInputSchema,
  roomLifecycleSchema,
  roomServicesSchema,
} from "@smarthost/schemas";
import { can } from "@smarthost/shared";
import type { ActionResult, RoomAsset, ServicePricingType } from "@smarthost/types";
import { fail, ok } from "@smarthost/api-client";
import { getSessionUser } from "@/lib/auth/session";
import { getDataSource } from "@/lib/data";
import { isDemoMode } from "@/lib/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { guardedAction, requireOwnerId } from "./action";

export type RoomLifecycleInfo = mutations.RoomLifecycleInfo;

export interface RoomSetupService {
  id: string;
  name: string;
  unit: string;
  pricingType: ServicePricingType;
  unitPriceAmount: number;
}

export interface RoomSetupContext {
  /** active, non-metered services of the price list (điện/nước are billed from readings) */
  services: RoomSetupService[];
  /** room codes already used, per building id */
  codesByBuilding: Record<string, string[]>;
  currentRooms: number;
  /** subscription_plans.max_rooms of the effective plan (null = unlimited) */
  maxRooms: number | null;
  planName: string;
}

const LIVE_SUBSCRIPTION = ["trialing", "active", "past_due"];

/** Data the create-room dialog needs (price list, taken codes, plan quota). Read-only: also works in demo mode. */
export async function roomSetupContextAction(): Promise<ActionResult<RoomSetupContext>> {
  const user = await getSessionUser();
  if (!user) return fail("UNAUTHENTICATED", "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.");
  if (!can(user.roles, "room.manage") || !user.ownerId) return fail("FORBIDDEN", "Bạn không có quyền thực hiện thao tác này.");
  const ownerId = user.ownerId;
  try {
    const ds = await getDataSource();
    const [rooms, archived, services, sub, plans] = await Promise.all([
      ds.listRooms(ownerId),
      // "Ngừng sử dụng" rooms keep their code (unique per building) but do not count against the plan
      ds.listRooms(ownerId, { archived: true }),
      ds.listServices(ownerId),
      ds.getOwnerSubscription(ownerId),
      ds.listSubscriptionPlans(),
    ]);
    // same rule as private.owner_plan(): a live subscription's plan, otherwise the free plan
    const plan = sub && LIVE_SUBSCRIPTION.includes(sub.status) ? sub.plan : plans.find((p) => p.code === "free");
    const codesByBuilding: Record<string, string[]> = {};
    for (const r of [...rooms, ...archived]) (codesByBuilding[r.building_id] ??= []).push(r.code);
    return ok({
      services: services
        .filter((s) => s.is_active && s.pricing_type !== "metered")
        .map((s) => ({ id: s.id, name: s.name, unit: s.unit, pricingType: s.pricing_type, unitPriceAmount: Number(s.unit_price_amount) })),
      codesByBuilding,
      currentRooms: rooms.length,
      maxRooms: plan ? (plan.max_rooms ?? null) : null,
      planName: plan?.name ?? "Gói hiện tại",
    });
  } catch {
    return fail("INTERNAL_ERROR", "Không tải được bảng giá dịch vụ và hạn mức gói. Vui lòng thử lại.");
  }
}

export async function createRoomsBatchAction(input: unknown): Promise<ActionResult<{ ids: string[] }>> {
  return guardedAction({ capability: "room.manage", schema: roomBatchInputSchema, input }, async ({ user, supabase }, raw) => {
    const r = await mutations.createRoomsBatch(supabase, requireOwnerId(user), raw);
    if (r.ok) ["/dashboard/rooms", "/dashboard", "/dashboard/buildings"].forEach((p) => revalidatePath(p));
    return r;
  });
}

/** Thiết bị của phòng (drawer 3D tải khi mở). Demo: danh sách rỗng (dữ liệu mẫu không có thiết bị). */
export async function listRoomAssetsAction(input: unknown): Promise<ActionResult<{ assets: RoomAsset[]; available: boolean }>> {
  const user = await getSessionUser();
  if (!user) return fail("UNAUTHENTICATED", "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.");
  if (!can(user.roles, "room.view") || !user.ownerId) return fail("FORBIDDEN", "Bạn không có quyền thực hiện thao tác này.");
  const parsed = roomAssetListSchema.safeParse(input);
  if (!parsed.success) return fail("VALIDATION_ERROR", "Dữ liệu chưa hợp lệ.");
  if (isDemoMode()) return ok({ assets: [], available: true });
  const supabase = await createSupabaseServerClient();
  if (!supabase) return fail("NOT_CONFIGURED", "Hệ thống chưa kết nối cơ sở dữ liệu.");
  return mutations.listRoomAssets(supabase, user.ownerId, parsed.data.roomId);
}

function refreshRoom(result: ActionResult<RoomAsset>): ActionResult<RoomAsset> {
  // the rooms page too: its 3D view draws the equipment
  if (result.ok) [`/dashboard/rooms/${result.data.room_id}`, "/dashboard/rooms"].forEach((p) => revalidatePath(p));
  return result;
}

export async function addRoomAssetAction(input: unknown): Promise<ActionResult<RoomAsset>> {
  return guardedAction({ capability: "room.manage", schema: roomAssetCreateSchema, input }, async ({ user, supabase }, raw) =>
    refreshRoom(await mutations.addRoomAsset(supabase, requireOwnerId(user), raw)),
  );
}

export async function updateRoomAssetAction(input: unknown): Promise<ActionResult<RoomAsset>> {
  return guardedAction({ capability: "room.manage", schema: roomAssetUpdateSchema, input }, async ({ user, supabase }, raw) =>
    refreshRoom(await mutations.updateRoomAsset(supabase, requireOwnerId(user), raw)),
  );
}

/** Tình trạng + ghi chú: OWNER/MANAGER và STAFF (khu được giao — RLS + trigger guard kiểm). */
export async function setRoomAssetConditionAction(input: unknown): Promise<ActionResult<RoomAsset>> {
  return guardedAction(
    { capability: (u) => can(u.roles, "room.manage") || u.roles.includes("STAFF"), schema: roomAssetConditionSchema, input },
    async ({ user, supabase }, raw) => refreshRoom(await mutations.setRoomAssetCondition(supabase, requireOwnerId(user), raw)),
  );
}

export async function deleteRoomAssetAction(input: unknown): Promise<ActionResult<{ id: string }>> {
  return guardedAction({ capability: "room.manage", schema: roomAssetDeleteSchema, input }, async ({ user, supabase }, raw) => {
    const r = await mutations.deleteRoomAsset(supabase, requireOwnerId(user), raw);
    if (r.ok) revalidatePath("/dashboard/rooms");
    return r;
  });
}

/** Dịch vụ của phòng: danh sách mới thay danh sách cũ, áp dụng cho hóa đơn lập sau đó. */
export async function saveRoomServicesAction(input: unknown): Promise<ActionResult<{ count: number }>> {
  return guardedAction({ capability: "room.manage", schema: roomServicesSchema, input }, async ({ user, supabase }, raw, parsed) => {
    const r = await mutations.saveRoomServices(supabase, requireOwnerId(user), raw);
    if (r.ok) revalidatePath(`/dashboard/rooms/${parsed.roomId}`);
    return r;
  });
}

// ── vòng đời phòng (20261225000100) ─────────────────────────────────────────
const ROOM_PATHS = ["/dashboard/rooms", "/dashboard", "/dashboard/buildings", "/dashboard/properties"];

/** Xóa hẳn phòng chưa từng dùng. Phòng có lịch sử → CONFLICT (ROOM_HAS_HISTORY) — UI đề nghị "Ngừng sử dụng". */
export async function deleteRoomAction(input: unknown): Promise<ActionResult<{ id: string }>> {
  return guardedAction({ capability: "room.manage", schema: roomLifecycleSchema, input }, async ({ user, supabase }, raw) => {
    const r = await mutations.deleteRoom(supabase, requireOwnerId(user), raw);
    if (r.ok) ROOM_PATHS.forEach((p) => revalidatePath(p));
    return r;
  });
}

export async function archiveRoomAction(input: unknown): Promise<ActionResult<{ id: string }>> {
  return guardedAction({ capability: "room.manage", schema: roomLifecycleSchema, input }, async ({ user, supabase }, raw) => {
    const r = await mutations.archiveRoom(supabase, requireOwnerId(user), raw);
    if (r.ok) [...ROOM_PATHS, `/dashboard/rooms/${r.data.id}`].forEach((p) => revalidatePath(p));
    return r;
  });
}

export async function restoreRoomAction(input: unknown): Promise<ActionResult<{ id: string }>> {
  return guardedAction({ capability: "room.manage", schema: roomLifecycleSchema, input }, async ({ user, supabase }, raw) => {
    const r = await mutations.restoreRoom(supabase, requireOwnerId(user), raw);
    if (r.ok) [...ROOM_PATHS, `/dashboard/rooms/${r.data.id}`].forEach((p) => revalidatePath(p));
    return r;
  });
}

/** What the "Xóa / Ngừng sử dụng" dialog shows. Read-only — demo derives it from the sample room (no writes). */
export async function roomLifecycleInfoAction(input: unknown): Promise<ActionResult<RoomLifecycleInfo>> {
  const user = await getSessionUser();
  if (!user) return fail("UNAUTHENTICATED", "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.");
  if (!can(user.roles, "room.manage") || !user.ownerId) return fail("FORBIDDEN", "Bạn không có quyền thực hiện thao tác này.");
  const parsed = roomLifecycleSchema.safeParse(input);
  if (!parsed.success) return fail("VALIDATION_ERROR", "Phòng không hợp lệ.");
  if (isDemoMode()) {
    const room = await (await getDataSource()).getRoom(user.ownerId, parsed.data.roomId);
    if (!room) return fail("NOT_FOUND", "Không tìm thấy phòng.");
    return ok({
      roomId: room.id,
      code: room.code,
      archivedAt: room.archived_at ?? null,
      inUse: room.status === "occupied" || room.status === "reserved",
      history: { contracts: room.activeContract ? 1 : 0, invoices: room.recentInvoices.length, readings: room.recentReadings.length, maintenance: 0 },
      openInvoices: room.recentInvoices.filter((i) => ["issued", "partially_paid", "overdue"].includes(i.status)).length,
    });
  }
  const supabase = await createSupabaseServerClient();
  if (!supabase) return fail("NOT_CONFIGURED", "Hệ thống chưa kết nối cơ sở dữ liệu.");
  return mutations.roomLifecycleInfo(supabase, user.ownerId, parsed.data);
}
