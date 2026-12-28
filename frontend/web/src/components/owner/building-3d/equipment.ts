/**
 * Room equipment (`room_assets`) → what the 3D view can draw. Landlords type names freely ("Điều hòa Daikin 1HP"), so the
 * name decides, accent-insensitive and on whole words; the category only helps for cooling and water heaters.
 * Anything not recognised is not drawn (never a stand-in): it stays in the room's list and is counted as "chưa có hình vẽ".
 */
import type { RoomAsset, RoomAssetCategory, RoomAssetCondition } from "@smarthost/types";

export type Room3DAsset = Pick<RoomAsset, "name" | "category" | "quantity" | "condition">;

export type EquipmentKind =
  | "bed"
  | "mattress"
  | "wardrobe"
  | "table"
  | "chair"
  | "curtain"
  | "aircon"
  | "ceilingFan"
  | "fan"
  | "heater"
  | "kitchen"
  | "stove"
  | "fridge"
  | "washer"
  | "lamp"
  | "tv"
  | "shelf"
  | "toilet"
  | "sink";

const plain = (s: string) =>
  ` ${s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()} `;

/** Things that only mention a piece of furniture: keys, remotes, bedding, irons… */
const NOT_FURNITURE =
  /^ (chia|khoa|the|remote|dieu khien|o cam|cong tac|chan|ga|drap|goi|ban (ui|la|chai)|may hut|quat (hut|thong gio)|cay nuoc|may loc)\b/;

/** First match wins: the specific names come before the words they contain ("tủ lạnh" before "tủ", "kệ bếp" before "bếp"). */
const RULES: ReadonlyArray<[RegExp, readonly EquipmentKind[]]> = [
  [/ (tu lanh|tu dong|tu mat) /, ["fridge"]],
  [/ (may giat|may say) /, ["washer"]],
  [/ (nuoc nong|nong lanh) /, ["heater"]],
  [/ (may lanh|dieu hoa|may dieu hoa) /, ["aircon"]],
  [/ quat tran /, ["ceilingFan"]],
  [/ quat /, ["fan"]],
  [/ (tivi|ti vi|tv|television|smart tv) /, ["tv"]],
  [/ (tu dau giuong|tu giay|tu sach|ke sach|ke tivi) /, ["shelf"]],
  [/ (ke bep|tu bep|ban bep) /, ["kitchen"]],
  [/ bep /, ["stove"]],
  [/ (bon cau|bet|toilet|xi bet) /, ["toilet"]],
  [/ (lavabo|bon rua|chau rua) /, ["sink"]],
  [/ giuong\b.* (nem|dem) /, ["bed", "mattress"]],
  [/ (nem|dem) /, ["mattress"]],
  [/ giuong /, ["bed"]],
  [/ (tu quan ao|tu ao|tu go|tu nhom|tu nhua|tu vai|tu) /, ["wardrobe"]],
  [/ ban\b.* ghe /, ["table", "chair"]],
  [/ ban /, ["table"]],
  [/ ghe /, ["chair"]],
  [/ (rem|man cua) /, ["curtain"]],
  [/ (den|bong den) /, ["lamp"]],
  [/ ke /, ["shelf"]],
];
const BY_CATEGORY: Partial<Record<RoomAssetCategory, readonly EquipmentKind[]>> = { cooling: ["aircon"], water_heater: ["heater"] };

export function equipmentKinds(asset: Pick<Room3DAsset, "name" | "category">): readonly EquipmentKind[] {
  const name = plain(asset.name);
  if (NOT_FURNITURE.test(name)) return [];
  return RULES.find(([re]) => re.test(name))?.[1] ?? BY_CATEGORY[asset.category] ?? [];
}

export interface EquipmentItem {
  kind: EquipmentKind;
  condition: RoomAssetCondition;
}

/** Large pieces take their place first; at most this many of one kind are drawn (the list keeps the real quantity). */
const LIMIT: Record<EquipmentKind, number> = {
  bed: 2, mattress: 2, wardrobe: 2, fridge: 1, washer: 1, kitchen: 1, table: 2, toilet: 1, sink: 1, stove: 1, tv: 1, shelf: 2, chair: 3, fan: 2,
  aircon: 2, heater: 1, curtain: 1, ceilingFan: 1, lamp: 2,
};
const ORDER = Object.keys(LIMIT) as EquipmentKind[];
const WORST: Record<RoomAssetCondition, number> = { broken: 0, needs_maintenance: 1, good: 2 };

/** One entry per piece to draw, damaged ones first so a limit never hides them. */
export function equipmentItems(assets: readonly Room3DAsset[]): EquipmentItem[] {
  const all = assets.flatMap((a) =>
    equipmentKinds(a).flatMap((kind) => Array.from({ length: Math.min(LIMIT[kind], Math.max(0, Math.trunc(a.quantity))) }, () => ({ kind, condition: a.condition }))),
  );
  return ORDER.flatMap((kind) =>
    all
      .filter((x) => x.kind === kind)
      .sort((x, y) => WORST[x.condition] - WORST[y.condition])
      .slice(0, LIMIT[kind]),
  );
}

export interface EquipmentSummary {
  /** lines of the list */
  total: number;
  broken: number;
  needsMaintenance: number;
  /** lines the 3D view has no drawing for */
  undrawn: number;
}

export function equipmentSummary(assets: readonly Room3DAsset[]): EquipmentSummary {
  return {
    total: assets.length,
    broken: assets.filter((a) => a.condition === "broken").length,
    needsMaintenance: assets.filter((a) => a.condition === "needs_maintenance").length,
    undrawn: assets.filter((a) => equipmentKinds(a).length === 0).length,
  };
}

/** "5 thiết bị, 1 hỏng, 1 cần bảo trì" — tooltip and the accessible room list. */
export function equipmentText(assets: readonly Room3DAsset[]): string {
  const s = equipmentSummary(assets);
  if (!s.total) return "Chưa nhập thiết bị";
  return [`${s.total} thiết bị`, s.broken ? `${s.broken} hỏng` : "", s.needsMaintenance ? `${s.needsMaintenance} cần bảo trì` : ""].filter(Boolean).join(", ");
}
