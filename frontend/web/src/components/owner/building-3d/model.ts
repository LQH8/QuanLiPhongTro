/**
 * Data model of the 3D view (serialisable — built on the server page, read by the client scene).
 *
 * Two "lenses" colour the rooms:
 *  - status  (default): the same RoomKind as the 2D Sơ đồ — Trống · Đang thuê · Còn nợ · Đã cọc · Bảo trì
 *                       (room-kind.ts is the one source of names, tones and icons)
 *  - payment (Thanh toán): this month's money at a glance — Đã thanh toán · Chờ thanh toán · Quá hạn · Chưa lập hóa đơn
 *
 * Payment rule (display only, same overdue rule as every other screen via displayInvoiceStatus):
 *   any unpaid issued invoice past its due date → Quá hạn
 *   else any unpaid issued invoice              → Chờ thanh toán
 *   else this month's invoice exists (settled)  → Đã thanh toán
 *   else the room has an active contract        → Chưa lập hóa đơn (tháng này)
 *   else                                        → none (no tenant: not part of the lens)
 * Draft and void invoices never count.
 *
 * Third lens — utility (Điện nước): this period's meters against each meter's usual level (periodAnomalies, the same
 * rule as the Điện nước page): a spike → Tăng bất thường; a drop / zero / below the old value → Thấp / bằng 0;
 * readings with nothing odd → Bình thường (a rented room needs both meters); a rented room missing a meter → Chưa ghi;
 * else none.
 */
import type { Invoice, InvoiceStatus, RoomEquipmentItem, RoomListItem, RoomStatus } from "@smarthost/types";
import {
  calcConsumption,
  displayInvoiceStatus,
  meterKey,
  periodAnomalies,
  periodOf,
  usageBaselines,
  type MeterReadingLike,
  type StatusTone,
} from "@smarthost/shared";
import { ArrowDownToLine, CircleCheck, Clock, FilePlus2, Minus, PenLine, TrendingUp, TriangleAlert, type LucideIcon } from "lucide-react";
import { roomKindOf, type RoomKind } from "../room-kind";
import type { Room3DAsset } from "./equipment";

export type PaymentState = "paid" | "pending" | "overdue" | "unbilled" | "none";

export const PAYMENT_STATE: Record<PaymentState, { label: string; tone: StatusTone; icon: LucideIcon }> = {
  paid: { label: "Đã thanh toán", tone: "success", icon: CircleCheck },
  pending: { label: "Chờ thanh toán", tone: "warning", icon: Clock },
  overdue: { label: "Quá hạn", tone: "danger", icon: TriangleAlert },
  unbilled: { label: "Chưa lập hóa đơn", tone: "neutral", icon: FilePlus2 },
  none: { label: "Không có người thuê", tone: "neutral", icon: Minus },
};

export type UtilityState = "alert" | "low" | "normal" | "missing" | "none";

export const UTILITY_STATE: Record<UtilityState, { label: string; tone: StatusTone; icon: LucideIcon }> = {
  alert: { label: "Tăng bất thường", tone: "danger", icon: TrendingUp },
  low: { label: "Thấp / bằng 0", tone: "warning", icon: ArrowDownToLine },
  normal: { label: "Bình thường", tone: "success", icon: CircleCheck },
  missing: { label: "Chưa ghi tháng này", tone: "neutral", icon: PenLine },
  none: { label: "Không có người thuê", tone: "neutral", icon: Minus },
};

export interface Room3DMeter {
  /** this period's billed usage (kWh / m³) */
  usage: number;
  /** the meter's usual usage, when known */
  usual: number | null;
  /** short Vietnamese note when the reading is odd */
  note: string | null;
  flagged: boolean;
}

export interface Room3DUtility {
  state: UtilityState;
  electricity: Room3DMeter | null;
  water: Room3DMeter | null;
}

export interface UtilityInput {
  period: string;
  /** readings of `period` */
  readings: readonly MeterReadingLike[];
  /** readings of the periods before it (BASELINE_MONTHS) */
  history: readonly MeterReadingLike[];
}

const NO_UTILITY: Room3DUtility = { state: "none", electricity: null, water: null };

export function utilityByRoom(rooms: readonly { id: string; status: RoomStatus }[], input: UtilityInput): Map<string, Room3DUtility> {
  const occupied = new Set(rooms.filter((r) => r.status === "occupied").map((r) => r.id));
  const odd = periodAnomalies({ readings: input.readings, history: input.history, period: input.period, occupiedRoomIds: occupied });
  const usual = usageBaselines(input.history, input.period);
  const out = new Map<string, Room3DUtility>();
  for (const room of rooms) {
    const meter = (type: "electricity" | "water"): Room3DMeter | null => {
      const r = input.readings.find((x) => x.room_id === room.id && x.utility_type === type && x.period === input.period);
      if (!r) return null;
      const a = odd.get(meterKey(room.id, type));
      let usage = 0;
      try {
        usage = calcConsumption(r);
      } catch {
        usage = 0;
      }
      return { usage, usual: usual.get(meterKey(room.id, type)) ?? null, note: a?.message ?? null, flagged: Boolean(a) };
    };
    const electricity = meter("electricity");
    const water = meter("water");
    const kinds = [odd.get(meterKey(room.id, "electricity"))?.kind, odd.get(meterKey(room.id, "water"))?.kind];
    const state: UtilityState = kinds.includes("spike")
      ? "alert"
      : kinds.some((k) => k === "drop" || k === "zero" || k === "below_previous")
        ? "low"
        : occupied.has(room.id)
          ? electricity && water
            ? "normal"
            : "missing" // a rented room needs both meters this month (same rule as "Chỉ hiện phòng chưa ghi")
          : electricity || water
            ? "normal"
            : "none";
    out.set(room.id, { state, electricity, water });
  }
  return out;
}

const COUNTED: ReadonlySet<InvoiceStatus> = new Set(["issued", "partially_paid", "overdue", "paid"]);

export type PaymentInvoice = Pick<Invoice, "id" | "room_id" | "invoice_no" | "period" | "status" | "due_date" | "total_amount" | "paid_amount">;

export function paymentStateOf(
  room: { activeContractId: string | null },
  invoices: readonly PaymentInvoice[],
  now: Date = new Date(),
): PaymentState {
  const live = invoices.filter((i) => COUNTED.has(i.status));
  const unpaid = live.filter((i) => i.status !== "paid" && i.total_amount > i.paid_amount);
  if (unpaid.some((i) => displayInvoiceStatus(i, now).status === "overdue")) return "overdue";
  if (unpaid.length) return "pending";
  const period = periodOf(now);
  if (live.some((i) => i.period === period)) return "paid";
  return room.activeContractId ? "unbilled" : "none";
}

export interface Room3DInvoice {
  id: string;
  no: string;
  period: string;
  total: number;
  paid: number;
  dueDate: string | null;
  label: string;
  tone: StatusTone;
}

export interface Room3D {
  id: string;
  code: string;
  buildingId: string;
  floorId: string | null;
  status: RoomStatus;
  kind: RoomKind;
  payment: PaymentState;
  tenantName: string | null;
  occupantCount: number;
  maxOccupants: number;
  areaM2: number | null;
  rent: number;
  deposit: number;
  outstanding: number;
  contractEndDate: string | null;
  /** this month's invoice, else the latest unpaid one */
  invoice: Room3DInvoice | null;
  /** Điện nước lens */
  utility: Room3DUtility;
  /** handover equipment (room_assets): what the opened room contains */
  assets: Room3DAsset[];
}

export function toRooms3D(
  rooms: readonly RoomListItem[],
  invoices: readonly PaymentInvoice[],
  now: Date = new Date(),
  utility?: UtilityInput,
  assets: readonly RoomEquipmentItem[] = [],
): Room3D[] {
  const utilities = utility ? utilityByRoom(rooms, utility) : null;
  const equipment = new Map<string, Room3DAsset[]>();
  for (const { room_id, name, category, quantity, condition } of assets)
    (equipment.get(room_id) ?? equipment.set(room_id, []).get(room_id)!).push({ name, category, quantity, condition });
  const byRoom = new Map<string, PaymentInvoice[]>();
  for (const i of invoices) (byRoom.get(i.room_id) ?? byRoom.set(i.room_id, []).get(i.room_id)!).push(i);
  const period = periodOf(now);
  return rooms.map((r) => {
    const mine = (byRoom.get(r.id) ?? []).filter((i) => COUNTED.has(i.status));
    const shown =
      mine.find((i) => i.period === period) ??
      [...mine].filter((i) => i.total_amount > i.paid_amount).sort((a, b) => b.period.localeCompare(a.period))[0] ??
      null;
    const d = shown ? displayInvoiceStatus(shown, now) : null;
    return {
      id: r.id,
      code: r.code,
      buildingId: r.building_id,
      floorId: r.floor_id,
      status: r.status,
      kind: roomKindOf(r),
      payment: paymentStateOf(r, mine, now),
      tenantName: r.currentTenantName,
      occupantCount: r.occupantCount,
      maxOccupants: r.max_occupants,
      areaM2: r.area_m2,
      rent: r.base_rent_amount,
      deposit: r.deposit_amount,
      outstanding: r.outstandingAmount,
      contractEndDate: r.contractEndDate,
      invoice:
        shown && d
          ? { id: shown.id, no: shown.invoice_no, period: shown.period, total: shown.total_amount, paid: shown.paid_amount, dueDate: shown.due_date, label: d.label, tone: d.tone }
          : null,
      utility: utilities?.get(r.id) ?? NO_UTILITY,
      assets: equipment.get(r.id) ?? [],
    };
  });
}

/** Room code as a sign: "P.101" for bare numbers, the code itself otherwise ("A201"). */
export function roomLabel(code: string) {
  return /^\d+$/.test(code.trim()) ? `P.${code.trim()}` : code.trim();
}
