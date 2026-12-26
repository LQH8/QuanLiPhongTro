/**
 * Tạo nhiều phòng một lần + thiết bị bàn giao — pure helpers shared by the web wizard, the mobile app and tests.
 * The DB function public.create_rooms_bulk re-checks everything (duplicates, plan limit, values); these helpers only
 * make the preview honest before the owner presses "Tạo X phòng".
 */
import type { RoomAssetCategory, RoomAssetCondition } from "@smarthost/types";
import type { StatusMeta } from "./status";

/** Mẫu tên phòng: {tầng} (hoặc {floor}) = số tầng, {số} (hoặc {n}) = thứ tự phòng trong tầng, đệm 0 theo `pad`. */
export function roomCodeFromPattern(pattern: string, p: { floor: number; index: number; pad: number }): string {
  const n = String(p.index).padStart(Math.max(1, Math.min(3, p.pad)), "0");
  return pattern
    .replace(/\{(tầng|floor)\}/gi, String(p.floor))
    .replace(/\{(số|n)\}/gi, n)
    .trim();
}

export interface RoomDraftSeed {
  /** stable key for the preview row (floor + index) */
  key: string;
  floorId: string;
  floorName: string;
  code: string;
}

export function buildRoomBatch(o: {
  floors: Array<{ id: string; level: number; name: string }>;
  perFloor: number;
  pattern: string;
  pad: number;
  start?: number;
}): RoomDraftSeed[] {
  const start = Math.max(0, Math.trunc(o.start ?? 1));
  const per = Math.max(0, Math.trunc(o.perFloor));
  return [...o.floors]
    .sort((a, b) => a.level - b.level)
    .flatMap((f) =>
      Array.from({ length: per }, (_, i) => ({
        key: `${f.id}:${start + i}`,
        floorId: f.id,
        floorName: f.name,
        code: roomCodeFromPattern(o.pattern, { floor: f.level, index: start + i, pad: o.pad }),
      })),
    );
}

/** Comparison key for room codes: the DB treats "a101 " and "A101" as the same room in a building. */
export function normalizeRoomCode(code: string): string {
  return code.trim().toUpperCase();
}

/** Normalized codes that repeat inside the batch or already exist in the building. */
export function findDuplicateCodes(codes: string[], existing: string[]): Set<string> {
  const taken = new Set(existing.map(normalizeRoomCode));
  const seen = new Set<string>();
  const dup = new Set<string>();
  for (const raw of codes) {
    const c = normalizeRoomCode(raw);
    if (!c) continue;
    if (taken.has(c) || seen.has(c)) dup.add(c);
    seen.add(c);
  }
  return dup;
}

/** Plan quota (subscription_plans.max_rooms counts every room of the owner; null = unlimited). */
export function planRoomQuota(o: { maxRooms: number | null; currentRooms: number; requested: number }): {
  allowed: boolean;
  remaining: number | null;
  over: number;
} {
  if (o.maxRooms === null) return { allowed: true, remaining: null, over: 0 };
  const remaining = Math.max(0, o.maxRooms - o.currentRooms);
  const over = Math.max(0, o.currentRooms + o.requested - o.maxRooms);
  return { allowed: over === 0, remaining, over };
}

// ── thiết bị bàn giao ─────────────────────────────────────────────────────

export const ROOM_ASSET_CONDITION: Record<RoomAssetCondition, StatusMeta> = {
  good: { label: "Tốt", tone: "success" },
  needs_maintenance: { label: "Cần bảo trì", tone: "warning" },
  broken: { label: "Hỏng", tone: "danger" },
};

export const ROOM_ASSET_CATEGORY: Record<RoomAssetCategory, string> = {
  cooling: "Làm mát",
  water_heater: "Nước nóng",
  furniture: "Nội thất",
  appliance: "Thiết bị điện",
  kitchen: "Bếp",
  electrical: "Điện & chiếu sáng",
  other: "Khác",
};

/** Quick-pick list. Values are typical replacement prices (owner edits them); never billed automatically. */
export const ASSET_PRESETS: ReadonlyArray<{ name: string; category: RoomAssetCategory; compensation_amount: number }> = [
  { name: "Máy lạnh", category: "cooling", compensation_amount: 6_000_000 },
  { name: "Quạt trần", category: "cooling", compensation_amount: 800_000 },
  { name: "Máy nước nóng", category: "water_heater", compensation_amount: 2_500_000 },
  { name: "Giường", category: "furniture", compensation_amount: 2_000_000 },
  { name: "Nệm", category: "furniture", compensation_amount: 1_500_000 },
  { name: "Tủ quần áo", category: "furniture", compensation_amount: 1_800_000 },
  { name: "Bàn ghế", category: "furniture", compensation_amount: 800_000 },
  { name: "Rèm cửa", category: "furniture", compensation_amount: 400_000 },
  { name: "Kệ bếp", category: "kitchen", compensation_amount: 1_500_000 },
  { name: "Bếp điện", category: "kitchen", compensation_amount: 1_200_000 },
  { name: "Tủ lạnh", category: "appliance", compensation_amount: 4_000_000 },
  { name: "Máy giặt", category: "appliance", compensation_amount: 5_000_000 },
  { name: "Đèn chiếu sáng", category: "electrical", compensation_amount: 200_000 },
  { name: "Chìa khóa / thẻ từ", category: "other", compensation_amount: 100_000 },
];

/** Tổng giá trị tài sản phòng = Σ số lượng × đền bù mỗi cái (VND, integer). */
export function assetTotalAmount(assets: ReadonlyArray<{ quantity: number; compensation_amount: number }>): number {
  return assets.reduce((sum, a) => sum + Math.trunc(a.quantity) * Math.trunc(a.compensation_amount), 0);
}
