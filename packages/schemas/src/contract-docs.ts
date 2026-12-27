import { z } from "zod";
import { amountSchema, isoDateSchema, nonEmpty, optionalText, uuidSchema, vnPhoneSchema } from "./common";

/** Issue (or re-issue while unsigned) the contract document from the current records. */
export const issueContractDocumentSchema = z.object({ contractId: uuidSchema });
export type IssueContractDocumentInput = z.input<typeof issueContractDocumentSchema>;

/** Sign the given version with the caller's own account (landlord in app, renter in the portal). */
export const signContractDocumentSchema = z.object({ documentId: uuidSchema, agreed: z.literal(true, { error: "Đánh dấu đã đọc và đồng ý" }) });
export type SignContractDocumentInput = z.input<typeof signContractDocumentSchema>;

/** The owner records that a party signed the printed copy of this version (optional scan as evidence). */
export const paperSignatureSchema = z
  .object({
    documentId: uuidSchema,
    party: z.enum(["owner", "tenant"]),
    tenantId: uuidSchema.optional(),
    evidencePath: z.string().max(300).optional(),
  })
  .refine((v) => (v.party === "tenant") === Boolean(v.tenantId), { path: ["tenantId"], message: "Chọn người thuê đã ký" });
export type PaperSignatureInput = z.input<typeof paperSignatureSchema>;

/** The landlord's own details printed on contracts (Luật Nhà ở 2023 Đ.163 k1: họ tên, địa chỉ). */
export const ownerProfileSchema = z.object({
  fullName: nonEmpty("Họ tên", 120),
  phone: vnPhoneSchema.optional().or(z.literal("").transform(() => undefined)),
  address: nonEmpty("Địa chỉ", 300),
});
export type OwnerProfileInput = z.input<typeof ownerProfileSchema>;

/** A manager's or staff member's own details; every landlord they work for sees these (trigger profile_to_employees). */
export const myProfileSchema = z.object({ fullName: nonEmpty("Họ tên", 120), phone: vnPhoneSchema });
export type MyProfileInput = z.input<typeof myProfileSchema>;


/** Phụ lục gia hạn (Luật Nhà ở 2023 Đ.170): new end date, optionally a new rent from a given day (default: day after the old end). */
export const proposeAmendmentSchema = z.object({
  contractId: uuidSchema,
  newEndDate: isoDateSchema,
  newRentAmount: amountSchema.optional(),
  rentFrom: isoDateSchema.optional(),
  note: optionalText(500),
});
export type ProposeAmendmentInput = z.input<typeof proposeAmendmentSchema>;

export const respondAmendmentSchema = z.object({ amendmentId: uuidSchema, accept: z.boolean() });
export type RespondAmendmentInput = z.input<typeof respondAmendmentSchema>;

export const amendmentIdSchema = z.object({ amendmentId: uuidSchema });
