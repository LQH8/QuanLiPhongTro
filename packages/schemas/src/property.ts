import { z } from "zod";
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
export type RoomQrCreateInput = z.input<typeof roomQrCreateSchema>;
