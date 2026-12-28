/**
 * Tạo nhiều phòng (nguyên tử) + thiết bị bàn giao (room_assets) — migration 20261224000100.
 * createRoomsBatch calls ONE SECURITY DEFINER function (create_rooms_bulk) that re-checks role, owner, duplicates and the
 * plan limit, so a failure in any room creates nothing. Asset CRUD goes through the session client (RLS + the
 * guard_room_asset_staff trigger); every query also filters on the server-resolved `ownerId`.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { ActionResult, RoomAsset } from "@smarthost/types";
import {
  roomAssetConditionSchema,
  roomAssetCreateSchema,
  roomAssetDeleteSchema,
  roomAssetUpdateSchema,
  roomBatchInputSchema,
  type RoomAssetConditionInput,
  type RoomAssetCreateInput,
  type RoomAssetData,
  type RoomAssetDeleteInput,
  type RoomAssetUpdateInput,
  type RoomBatchData,
  type RoomBatchInput,
} from "@smarthost/schemas";
import { fail, fromPostgrestError, isSchemaMissing, ok } from "../errors";

type Client = SupabaseClient;
type Id = { id: string };

interface SafeParser<T> {
  safeParse(input: unknown): { success: true; data: T } | { success: false; error: { issues: ReadonlyArray<{ path: ReadonlyArray<PropertyKey>; message: string }> } };
}

function parse<T>(schema: SafeParser<T>, input: unknown): { ok: true; data: T } | { ok: false; error: ReturnType<typeof fail> } {
  const r = schema.safeParse(input);
  if (r.success) return { ok: true, data: r.data };
  const fieldErrors: Record<string, string[]> = {};
  for (const issue of r.error.issues) {
    const key = issue.path.map(String).join(".") || "_form";
    (fieldErrors[key] ??= []).push(issue.message);
  }
  return { ok: false, error: fail("VALIDATION_ERROR", r.error.issues[0]?.message ?? "Dữ liệu không hợp lệ.", fieldErrors) };
}

type AssetData = RoomAssetData;
type BatchRoom = RoomBatchData["rooms"][number];
type ServicePick = RoomBatchData["services"][number];

const assetJson = (a: AssetData) => ({
  name: a.name,
  category: a.category,
  quantity: a.quantity,
  condition: a.condition,
  compensation_amount: a.compensationAmount,
  note: a.note,
});

/** Payload of create_rooms_bulk — exported for the single-room path in ./index (same function, one room). */
export function bulkRoomsPayload(ownerId: string, buildingId: string, rooms: BatchRoom[], services: ServicePick[]) {
  return {
    p_owner_id: ownerId,
    p_building_id: buildingId,
    p_rooms: rooms.map((r) => ({
      code: r.code,
      floor_id: r.floorId ?? null,
      area_m2: r.areaM2 ?? null,
      base_rent_amount: r.baseRentAmount,
      deposit_amount: r.depositAmount,
      max_occupants: r.maxOccupants,
      amenities: r.amenities,
      description: r.description,
      assets: r.assets.map(assetJson),
    })),
    p_services: services.map((s) => ({ service_id: s.serviceId, unit_price_amount: s.unitPriceAmount })),
  };
}

export async function callCreateRoomsBulk(c: Client, payload: ReturnType<typeof bulkRoomsPayload>): Promise<ActionResult<{ ids: string[] }>> {
  const { data, error } = await c.rpc("create_rooms_bulk", payload);
  if (error) return fromPostgrestError(error);
  const ids = Array.isArray(data) ? (data as string[]) : [];
  if (ids.length !== payload.p_rooms.length) return fail("INTERNAL_ERROR", "Đã có lỗi xảy ra. Vui lòng thử lại.");
  return ok({ ids });
}

/** Tạo nhiều phòng một lần: tất cả hoặc không phòng nào. */
export async function createRoomsBatch(c: Client, ownerId: string, input: RoomBatchInput): Promise<ActionResult<{ ids: string[] }>> {
  const p = parse(roomBatchInputSchema, input);
  if (!p.ok) return p.error;
  return callCreateRoomsBulk(c, bulkRoomsPayload(ownerId, p.data.buildingId, p.data.rooms, p.data.services));
}

// ── thiết bị bàn giao ─────────────────────────────────────────────────────

const assetRow = (a: AssetData) => ({
  name: a.name,
  category: a.category,
  quantity: a.quantity,
  condition: a.condition,
  compensation_amount: a.compensationAmount,
  note: a.note,
});

function toAsset(row: unknown): RoomAsset {
  const r = row as RoomAsset;
  return { ...r, quantity: Number(r.quantity), compensation_amount: Number(r.compensation_amount), sort_order: Number(r.sort_order ?? 0) };
}

async function one(q: PromiseLike<{ data: unknown; error: { code?: string; message?: string } | null }>): Promise<ActionResult<RoomAsset>> {
  const { data, error } = await q;
  if (error) return fromPostgrestError(error);
  if (!data) return fail("NOT_FOUND", "Không tìm thấy thiết bị hoặc bạn không có quyền.");
  return ok(toAsset(data));
}

/** Thiết bị của một phòng; `available: false` khi bảng chưa có (migration chưa áp dụng) — không phải lỗi. */
export async function listRoomAssets(c: Client, ownerId: string, roomId: string): Promise<ActionResult<{ assets: RoomAsset[]; available: boolean }>> {
  const { data, error } = await c
    .from("room_assets")
    .select("*")
    .eq("owner_id", ownerId)
    .eq("room_id", roomId)
    .order("sort_order")
    .order("created_at");
  if (error) return isSchemaMissing(error) ? ok({ assets: [], available: false }) : fromPostgrestError(error);
  return ok({ assets: ((data ?? []) as unknown[]).map(toAsset), available: true });
}

export async function addRoomAsset(c: Client, ownerId: string, input: RoomAssetCreateInput): Promise<ActionResult<RoomAsset>> {
  const p = parse(roomAssetCreateSchema, input);
  if (!p.ok) return p.error;
  const last = await c
    .from("room_assets")
    .select("sort_order")
    .eq("owner_id", ownerId)
    .eq("room_id", p.data.roomId)
    .order("sort_order", { ascending: false })
    .limit(1);
  if (last.error) return fromPostgrestError(last.error);
  const top = (last.data as Array<{ sort_order: number }> | null)?.[0]?.sort_order;
  return one(
    c.from("room_assets")
      .insert({ owner_id: ownerId, room_id: p.data.roomId, ...assetRow(p.data.data), sort_order: top === undefined ? 0 : Number(top) + 1 })
      .select("*")
      .single(),
  );
}

export async function updateRoomAsset(c: Client, ownerId: string, input: RoomAssetUpdateInput): Promise<ActionResult<RoomAsset>> {
  const p = parse(roomAssetUpdateSchema, input);
  if (!p.ok) return p.error;
  return one(c.from("room_assets").update(assetRow(p.data.data)).eq("owner_id", ownerId).eq("id", p.data.assetId).select("*").maybeSingle());
}

/** Đổi tình trạng (+ ghi chú) — đường duy nhất STAFF dùng được (DB guard chặn các cột khác). */
export async function setRoomAssetCondition(c: Client, ownerId: string, input: RoomAssetConditionInput): Promise<ActionResult<RoomAsset>> {
  const p = parse(roomAssetConditionSchema, input);
  if (!p.ok) return p.error;
  return one(
    c.from("room_assets").update({ condition: p.data.condition, note: p.data.note }).eq("owner_id", ownerId).eq("id", p.data.assetId).select("*").maybeSingle(),
  );
}

export async function deleteRoomAsset(c: Client, ownerId: string, input: RoomAssetDeleteInput): Promise<ActionResult<Id>> {
  const p = parse(roomAssetDeleteSchema, input);
  if (!p.ok) return p.error;
  const { data, error } = await c.from("room_assets").delete().eq("owner_id", ownerId).eq("id", p.data.assetId).select("id").maybeSingle();
  if (error) return fromPostgrestError(error);
  if (!data) return fail("NOT_FOUND", "Không tìm thấy thiết bị hoặc bạn không có quyền.");
  return ok({ id: (data as Id).id });
}
