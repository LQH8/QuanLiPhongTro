import { z } from "zod";
import { ROOM_ASSET_CATEGORIES, ROOM_ASSET_CONDITIONS } from "@smarthost/types";
import { amountSchema, nonEmpty, optionalText, uuidSchema } from "./common";

export const propertyInputSchema = z.object({
  name: nonEmpty("Tên khu trọ", 120),
  address: nonEmpty("Địa chỉ", 255),
  ward: optionalText(120),
  district: optionalText(120),
  province: nonEmpty("Tỉnh/Thành phố", 120),
  description: optionalText(2000),
});
export type PropertyInput = z.input<typeof propertyInputSchema>;

export const buildingInputSchema = z.object({
  propertyId: uuidSchema,
  name: nonEmpty("Tên tòa nhà", 120),
  code: z.string().trim().min(1, "Nhập mã tòa").max(20).regex(/^[A-Za-z0-9-]+$/, "Mã chỉ gồm chữ, số, gạch ngang"),
  floorsCount: z.number().int().min(1, "Ít nhất 1 tầng").max(100),
});
export type BuildingInput = z.input<typeof buildingInputSchema>;

/** The complex a building belongs to never changes (contracts, invoices); floors are added or dropped at the top. */
export const buildingUpdateSchema = buildingInputSchema.omit({ propertyId: true }).extend({ buildingId: uuidSchema });
export type BuildingUpdateInput = z.input<typeof buildingUpdateSchema>;

export const roomInputSchema = z.object({
  buildingId: uuidSchema,
  floorId: uuidSchema.nullable().optional(),
  code: z.string().trim().min(1, "Nhập mã phòng").max(20),
  areaM2: z.number().positive("Diện tích phải > 0").max(1000).nullable().optional(),
  baseRentAmount: amountSchema,
  depositAmount: amountSchema,
  maxOccupants: z.number().int().min(1).max(20),
  amenities: z.array(z.string().trim().max(50)).max(30).default([]),
  description: optionalText(2000),
});
export type RoomInput = z.input<typeof roomInputSchema>;

// ── thiết bị bàn giao & dịch vụ gắn lúc tạo phòng ────────────────────────
export const roomAssetInputSchema = z.object({
  name: nonEmpty("Tên thiết bị", 80),
  category: z.enum(ROOM_ASSET_CATEGORIES).default("other"),
  quantity: z.number({ message: "Nhập số lượng" }).int("Số lượng là số nguyên").min(1, "Ít nhất 1").max(999),
  condition: z.enum(ROOM_ASSET_CONDITIONS, { message: "Chọn tình trạng" }),
  /** đền bù cho MỖI cái, VND */
  compensationAmount: amountSchema.max(1_000_000_000, "Giá trị quá lớn"),
  note: optionalText(300),
});
export type RoomAssetInput = z.input<typeof roomAssetInputSchema>;

export const roomAssetCreateSchema = z.object({ roomId: uuidSchema, data: roomAssetInputSchema });
export const roomAssetUpdateSchema = z.object({ assetId: uuidSchema, data: roomAssetInputSchema });
/** STAFF (kiểm tra phòng): chỉ đổi tình trạng + ghi chú. */
export const roomAssetConditionSchema = z.object({
  assetId: uuidSchema,
  condition: z.enum(ROOM_ASSET_CONDITIONS),
  note: optionalText(300),
});
export const roomAssetDeleteSchema = z.object({ assetId: uuidSchema });
export const roomAssetListSchema = z.object({ roomId: uuidSchema });
/** Xóa phòng / Ngừng sử dụng / Mở lại (20261225000100). */
export const roomLifecycleSchema = z.object({ roomId: uuidSchema });
export type RoomLifecycleInput = z.input<typeof roomLifecycleSchema>;
export type RoomAssetCreateInput = z.input<typeof roomAssetCreateSchema>;
export type RoomAssetUpdateInput = z.input<typeof roomAssetUpdateSchema>;
export type RoomAssetConditionInput = z.input<typeof roomAssetConditionSchema>;
export type RoomAssetDeleteInput = z.input<typeof roomAssetDeleteSchema>;
/** Parsed asset (compensationAmount integer, note null when empty). */
export type RoomAssetData = z.output<typeof roomAssetInputSchema>;

/** Dịch vụ chọn từ bảng giá; unitPriceAmount = giá riêng của phòng (null = theo bảng giá). */
export const roomServicePickSchema = z.object({ serviceId: uuidSchema, unitPriceAmount: amountSchema.nullable().default(null) });
export type RoomServicePick = z.input<typeof roomServicePickSchema>;

const servicePicks = z
  .array(roomServicePickSchema)
  .max(20)
  .default([])
  .refine((list) => new Set(list.map((s) => s.serviceId)).size === list.length, "Dịch vụ bị chọn trùng");
const assetList = z.array(roomAssetInputSchema).max(50, "Tối đa 50 thiết bị mỗi phòng").default([]);

/** Dịch vụ của một phòng đã có: danh sách gửi lên thay thế danh sách đang gắn. */
export const roomServicesSchema = z.object({ roomId: uuidSchema, services: servicePicks });
export type RoomServicesInput = z.input<typeof roomServicesSchema>;

/** Tạo 1 phòng: như roomInputSchema + dịch vụ + thiết bị (lưu nguyên tử khi có một trong hai). */
export const roomCreateSchema = roomInputSchema.extend({ services: servicePicks, assets: assetList });
export type RoomCreateInput = z.input<typeof roomCreateSchema>;

const batchRoomSchema = roomInputSchema.omit({ buildingId: true }).extend({ assets: assetList });

/** Tạo nhiều phòng: một tòa, 1–200 phòng, dịch vụ chung cho cả lô. Mã trùng (không phân biệt hoa/thường, khoảng trắng) bị từ chối. */
export const roomBatchInputSchema = z
  .object({
    buildingId: uuidSchema,
    rooms: z.array(batchRoomSchema).min(1, "Chưa có phòng nào để tạo").max(200, "Tối đa 200 phòng mỗi lần"),
    services: servicePicks,
  })
  .superRefine((v, ctx) => {
    const seen = new Set<string>();
    v.rooms.forEach((r, i) => {
      const key = r.code.trim().toUpperCase();
      if (seen.has(key)) ctx.addIssue({ code: "custom", path: ["rooms", i, "code"], message: "Mã phòng bị trùng trong danh sách" });
      seen.add(key);
    });
  });
export type RoomBatchInput = z.input<typeof roomBatchInputSchema>;
export type RoomBatchData = z.output<typeof roomBatchInputSchema>;

/** Edit forms: `{ id, data }` so the create schema is reused unchanged (building is not movable — see updateRoom). */
export const propertyUpdateSchema = z.object({ propertyId: uuidSchema, data: propertyInputSchema });
export type PropertyUpdateInput = z.input<typeof propertyUpdateSchema>;

export const roomUpdateSchema = z.object({ roomId: uuidSchema, data: roomInputSchema });
export type RoomUpdateInput = z.input<typeof roomUpdateSchema>;

export const roomStatusUpdateSchema = z.object({
  roomId: uuidSchema,
  status: z.enum(["vacant", "reserved", "maintenance"]), // "occupied" is set by contract activation only
});

/** Printed room QR card. The raw token is generated server-side; only its sha256 is stored. */
export const roomQrCreateSchema = z.object({
  roomId: uuidSchema,
  purpose: z.enum(["room_info", "tenant_onboarding", "maintenance_report"]).default("room_info"),
});
/** Revoke the printed codes of a room, keeping the one just created (`keepId`) when given. */
export const roomQrRevokeSchema = z.object({ roomId: uuidSchema, keepId: uuidSchema.optional() });
export type RoomQrCreateInput = z.input<typeof roomQrCreateSchema>;

/** PCCC self-check keys — same list as FIRE_SAFETY_ITEMS in @smarthost/shared legal.ts (api test pins the match). */
export const FIRE_SAFETY_ITEM_KEYS = ["extinguisher", "escape_route", "alarm", "emergency_light", "secondary_exit", "electric_check"] as const;
const vnToday = () => new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 10);
export const fireSafetySchema = z.object({
  propertyId: uuidSchema,
  items: z.partialRecord(z.enum(FIRE_SAFETY_ITEM_KEYS), z.boolean()),
  checkedOn: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Ngày không hợp lệ (YYYY-MM-DD)")
    .refine((d) => d <= vnToday(), "Ngày kiểm tra không được ở tương lai")
    .optional(),
});
export type FireSafetyInput = z.input<typeof fireSafetySchema>;
