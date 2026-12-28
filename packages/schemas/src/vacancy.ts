import { z } from "zod";
import { VIEWING_STATUSES } from "@smarthost/types";
import { nonEmpty, optionalText, uuidSchema, vnPhoneSchema } from "./common";

/** Public vacancy link (20261229000100). */
export const LISTING_SLUG = /^[0-9a-f]{16}$/;

export const propertyListingSchema = z.object({
  propertyId: uuidSchema,
  active: z.boolean(),
  phone: vnPhoneSchema,
  intro: optionalText(500),
});
export type PropertyListingInput = z.input<typeof propertyListingSchema>;

export const roomPhotosSchema = z.object({ roomId: uuidSchema, paths: z.array(z.string().max(200)).max(6, "Tối đa 6 ảnh mỗi phòng") });
export type RoomPhotosInput = z.input<typeof roomPhotosSchema>;

/** `preferredAt` = value of <input type="datetime-local">, read as Vietnam time. */
export const viewingRequestSchema = z.object({
  slug: z.string().regex(LISTING_SLUG, "Đường dẫn không hợp lệ"),
  roomId: uuidSchema,
  name: nonEmpty("Họ tên", 80),
  phone: vnPhoneSchema,
  preferredAt: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, "Chọn ngày giờ muốn xem")
    .refine((v) => Date.parse(`${v}:00+07:00`) > Date.now(), "Chọn thời điểm sau lúc này")
    .refine((v) => !(Date.parse(`${v}:00+07:00`) > Date.now() + 60 * 86_400_000), "Chỉ hẹn trong 60 ngày tới"),
  note: optionalText(300),
  consent: z.boolean().refine((v) => v, "Cần đồng ý để chủ nhà liên hệ lại bạn"),
});
export type ViewingRequestInput = z.input<typeof viewingRequestSchema>;

export const viewingStatusSchema = z.object({ id: uuidSchema, status: z.enum(VIEWING_STATUSES) });
export type ViewingStatusInput = z.input<typeof viewingStatusSchema>;
