import { describe, expect, it } from "vitest";
import { contractInputSchema } from "./tenant";
import { ownerProfileSchema, paperSignatureSchema, signContractDocumentSchema } from "./contract-docs";

const id = "11111111-1111-4111-8111-111111111111";

describe("contract document schemas", () => {
  it("signing needs the explicit 'đã đọc và đồng ý' tick", () => {
    expect(signContractDocumentSchema.safeParse({ documentId: id, agreed: true }).success).toBe(true);
    expect(signContractDocumentSchema.safeParse({ documentId: id, agreed: false }).success).toBe(false);
    expect(signContractDocumentSchema.safeParse({ documentId: id }).success).toBe(false);
  });

  it("a paper signature of the renter names which renter, the landlord's does not", () => {
    expect(paperSignatureSchema.safeParse({ documentId: id, party: "tenant", tenantId: id }).success).toBe(true);
    expect(paperSignatureSchema.safeParse({ documentId: id, party: "tenant" }).success).toBe(false);
    expect(paperSignatureSchema.safeParse({ documentId: id, party: "owner", tenantId: id }).success).toBe(false);
  });

  it("the landlord profile needs an address; an empty phone is dropped", () => {
    expect(ownerProfileSchema.safeParse({ fullName: "Nguyễn Văn A", address: "" }).success).toBe(false);
    const ok = ownerProfileSchema.safeParse({ fullName: "Nguyễn Văn A", phone: "", address: "12 Trần Duy Hưng, Hà Nội" });
    expect(ok.success && ok.data.phone).toBeUndefined();
  });

  it("new contracts default to 30 days notice, 30 days deposit refund, bank transfer", () => {
    const r = contractInputSchema.parse({
      roomId: id,
      primaryTenantId: id,
      startDate: "2027-01-01",
      endDate: "2027-12-31",
      rentAmount: 3_000_000,
      depositAmount: 3_000_000,
      billingDay: 5,
    });
    expect(r).toMatchObject({ noticeDays: 30, depositRefundDays: 30, paymentMethod: "bank_transfer" });
    expect(contractInputSchema.safeParse({ ...r, noticeDays: 181 }).success).toBe(false);
  });
});

describe("termination + annex schemas (C2)", () => {
  const base = { contractId: id, terminatedOn: "2027-03-01", reason: "Chuyển đi" };
  it("defaults to mutual agreement; unilateral needs a ground of its own side and the notice day", async () => {
    const { terminateContractSchema } = await import("./tenant");
    expect(terminateContractSchema.parse(base).terminationType).toBe("mutual");
    expect(terminateContractSchema.safeParse({ ...base, terminationType: "owner_unilateral", noticeOn: "2027-01-15" }).success).toBe(false);
    expect(terminateContractSchema.safeParse({ ...base, terminationType: "owner_unilateral", ground: "no_repair", noticeOn: "2027-01-15" }).success).toBe(false);
    expect(terminateContractSchema.safeParse({ ...base, terminationType: "owner_unilateral", ground: "sublet" }).success).toBe(false);
    expect(terminateContractSchema.safeParse({ ...base, terminationType: "owner_unilateral", ground: "sublet", noticeOn: "2027-01-15" }).success).toBe(true);
    expect(terminateContractSchema.safeParse({ ...base, terminationType: "tenant_unilateral", ground: "no_repair", noticeOn: "2027-01-15" }).success).toBe(true);
    expect(terminateContractSchema.safeParse({ ...base, terminationType: "mutual", ground: "sublet" }).success).toBe(false);
  });

  it("an annex extends the end date; a new rent needs its start day only when the rent changes", async () => {
    const { proposeAmendmentSchema } = await import("./contract-docs");
    expect(proposeAmendmentSchema.safeParse({ contractId: id, newEndDate: "2028-01-01" }).success).toBe(true);
    expect(proposeAmendmentSchema.safeParse({ contractId: id, newEndDate: "2028-01-01", newRentAmount: 3_300_000, rentFrom: "2027-06-01" }).success).toBe(true);
    expect(proposeAmendmentSchema.safeParse({ contractId: id, newEndDate: "2028-01-01", newRentAmount: -1 }).success).toBe(false);
  });
});
