/**
 * Vòng đời phòng — migration 20261225000100.
 *  - deleteRoom   phòng CHƯA TỪNG DÙNG → xóa hẳn (dịch vụ, thiết bị, mã QR xóa theo). Có lịch sử → ROOM_HAS_HISTORY.
 *  - archiveRoom  phòng có lịch sử → "Ngừng sử dụng": ẩn khỏi danh sách/3D/lấp đầy, không tính vào gói; lịch sử giữ nguyên.
 *  - restoreRoom  mở lại (kiểm tra giới hạn gói).
 * Each calls ONE SECURITY DEFINER function that re-checks OWNER/MANAGER access on the room's owner; `ownerId` (from the
 * server session) is checked here first so a room of another owner is reported as not found, never touched.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { ActionResult } from "@smarthost/types";
import { roomLifecycleSchema, type RoomLifecycleInput } from "@smarthost/schemas";
import { fail, fromPostgrestError, ok } from "../errors";

type Client = SupabaseClient;
type Id = { id: string };
type Fn = "delete_room" | "archive_room" | "restore_room";

async function call(c: Client, ownerId: string, fn: Fn, input: RoomLifecycleInput): Promise<ActionResult<Id>> {
  const p = roomLifecycleSchema.safeParse(input);
  if (!p.success) return fail("VALIDATION_ERROR", "Phòng không hợp lệ.");
  const roomId = p.data.roomId;
  const found = await c.from("rooms").select("id").eq("owner_id", ownerId).eq("id", roomId).maybeSingle();
  if (found.error) return fromPostgrestError(found.error);
  if (!found.data) return fail("NOT_FOUND", "Không tìm thấy phòng hoặc bạn không có quyền.");
  const { error } = await c.rpc(fn, { p_room_id: roomId });
  if (error) return fromPostgrestError(error);
  return ok({ id: roomId });
}

export const deleteRoom = (c: Client, ownerId: string, input: RoomLifecycleInput) => call(c, ownerId, "delete_room", input);
export const archiveRoom = (c: Client, ownerId: string, input: RoomLifecycleInput) => call(c, ownerId, "archive_room", input);
export const restoreRoom = (c: Client, ownerId: string, input: RoomLifecycleInput) => call(c, ownerId, "restore_room", input);

export interface RoomLifecycleInfo {
  roomId: string;
  code: string;
  archivedAt: string | null;
  /** đang thuê / đã cọc / còn hợp đồng nháp hoặc hiệu lực → không xóa, không ngừng được */
  inUse: boolean;
  /** what keeps the room from being deleted (FK on delete restrict) */
  history: { contracts: number; invoices: number; readings: number; maintenance: number };
  /** issued / partially_paid / overdue invoices — archiving keeps them collectable, the dialog warns */
  openInvoices: number;
}

/** Read-only: what the "Xóa / Ngừng sử dụng" dialog shows before the owner confirms. RLS session client. */
export async function roomLifecycleInfo(c: Client, ownerId: string, input: RoomLifecycleInput): Promise<ActionResult<RoomLifecycleInfo>> {
  const p = roomLifecycleSchema.safeParse(input);
  if (!p.success) return fail("VALIDATION_ERROR", "Phòng không hợp lệ.");
  const roomId = p.data.roomId;
  const room = await c.from("rooms").select("*").eq("owner_id", ownerId).eq("id", roomId).maybeSingle();
  if (room.error) return fromPostgrestError(room.error);
  if (!room.data) return fail("NOT_FOUND", "Không tìm thấy phòng hoặc bạn không có quyền.");
  const r = room.data as { id: string; code: string; status: string; archived_at?: string | null };
  const count = (table: string, statuses?: string[]) => {
    let q = c.from(table).select("id", { count: "exact", head: true }).eq("owner_id", ownerId).eq("room_id", roomId);
    if (statuses) q = q.in("status", statuses);
    return q;
  };
  const [contracts, openContracts, invoices, openInvoices, readings, maintenance] = await Promise.all([
    count("rental_contracts"),
    count("rental_contracts", ["draft", "active"]),
    count("invoices"),
    count("invoices", ["issued", "partially_paid", "overdue"]),
    count("utility_readings"),
    count("maintenance_requests"),
  ]);
  const failed = [contracts, openContracts, invoices, openInvoices, readings, maintenance].find((x) => x.error);
  if (failed?.error) return fromPostgrestError(failed.error);
  return ok({
    roomId: r.id,
    code: r.code,
    archivedAt: r.archived_at ?? null,
    inUse: r.status === "occupied" || r.status === "reserved" || (openContracts.count ?? 0) > 0,
    history: { contracts: contracts.count ?? 0, invoices: invoices.count ?? 0, readings: readings.count ?? 0, maintenance: maintenance.count ?? 0 },
    openInvoices: openInvoices.count ?? 0,
  });
}
