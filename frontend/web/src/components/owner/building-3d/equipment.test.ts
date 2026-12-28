import { describe, expect, it } from "vitest";
import type { RoomAssetCategory } from "@smarthost/types";
import { ASSET_PRESETS } from "@smarthost/shared";
import { equipmentItems, equipmentKinds, equipmentSummary, equipmentText, type Room3DAsset } from "./equipment";

const kinds = (name: string, category: RoomAssetCategory = "other") => equipmentKinds({ name, category });
const asset = (over: Partial<Room3DAsset> = {}): Room3DAsset => ({ name: "Giường", category: "furniture", quantity: 1, condition: "good", ...over });

describe("equipment names", () => {
  it("knows every quick-pick name except keys", () => {
    for (const p of ASSET_PRESETS) expect([p.name, equipmentKinds(p).length > 0]).toEqual([p.name, !p.name.startsWith("Chìa khóa")]);
  });

  it.each([
    ["Điều hòa Daikin 1HP", ["aircon"]],
    ["may lanh LG", ["aircon"]],
    ["Tủ lạnh mini màu đen", ["fridge"]],
    ["Tủ áo gỗ", ["wardrobe"]],
    ["Tủ bếp", ["kitchen"]],
    ["Bếp từ đôi", ["stove"]],
    ["Bình nóng lạnh", ["heater"]],
    ["Quạt trần", ["ceilingFan"]],
    ["Quạt treo tường", ["fan"]],
    ["Bàn ghế", ["table", "chair"]],
    ["Bàn làm việc", ["table"]],
    ["Giường + nệm 1m6", ["bed", "mattress"]],
    ["Đệm lò xo", ["mattress"]],
    ["Smart TV Samsung", ["tv"]],
  ])("%s", (name, expected) => expect(kinds(name)).toEqual(expected));

  it("does not mistake accessories for furniture", () => {
    for (const n of ["Chìa khóa tủ", "Remote máy lạnh", "Điều khiển quạt", "Bàn ủi", "Bàn là", "Ga giường", "Chăn màn", "Quạt hút", "Wifi", "Gương"]) expect([n, kinds(n)]).toEqual([n, []]);
  });

  it("uses the category only where it says what the thing is", () => {
    expect(kinds("Daikin FTKB25", "cooling")).toEqual(["aircon"]);
    expect(kinds("Ariston 15L", "water_heater")).toEqual(["heater"]);
    expect(kinds("Gương", "furniture")).toEqual([]);
  });
});

describe("what gets drawn", () => {
  it("follows quantity up to the limit and keeps damaged pieces", () => {
    expect(equipmentItems([asset({ quantity: 2 })])).toHaveLength(2);
    expect(equipmentItems([asset({ quantity: 0 })])).toHaveLength(0);
    const beds = equipmentItems([asset({ quantity: 6 }), asset({ condition: "broken" })]);
    expect(beds.map((b) => b.condition)).toEqual(["broken", "good"]);
  });

  it("sums up a room in words", () => {
    expect(equipmentText([])).toBe("Chưa nhập thiết bị");
    const list = [asset(), asset({ name: "Máy lạnh", condition: "broken" }), asset({ name: "Gương", condition: "needs_maintenance" })];
    expect(equipmentText(list)).toBe("3 thiết bị, 1 hỏng, 1 cần bảo trì");
    expect(equipmentSummary(list).undrawn).toBe(1);
  });
});
