import { describe, expect, it } from "vitest";
import { cashPaymentSchema, contractInputSchema, signUpSchema, tenantInputSchema, utilityReadingInputSchema } from "./index";

const uuid = "8b3c1c56-8f4e-4f0e-9d3e-1a2b3c4d5e6f";

describe("schemas", () => {
  it("rejects contract ending before start", () => {
    const r = contractInputSchema.safeParse({
      roomId: uuid, primaryTenantId: uuid, startDate: "2026-12-01", endDate: "2026-11-01",
      rentAmount: 3000000, depositAmount: 3000000, billingDay: 5,
    });
    expect(r.success).toBe(false);
  });
  it("requires consent before storing CCCD", () => {
    const r = tenantInputSchema.safeParse({ fullName: "Nguyễn Văn A", phone: "0912345678", idNumber: "001099012345" });
    expect(r.success).toBe(false);
  });
  it("rejects decreasing meter without reset", () => {
    const r = utilityReadingInputSchema.safeParse({
      roomId: uuid, utilityType: "electricity", period: "2026-12-01", previousValue: 200, currentValue: 150,
    });
    expect(r.success).toBe(false);
  });
  it("rejects fractional cash payment", () => {
    const r = cashPaymentSchema.safeParse({
      invoiceId: uuid, amount: 1000.5, paidAt: "2026-12-07T10:00:00+07:00", idempotencyKey: uuid,
    });
    expect(r.success).toBe(false);
  });
  it("validates sign up password match", () => {
    const r = signUpSchema.safeParse({
      fullName: "Trần B", email: "b@example.com", phone: "0987654321", password: "abc12345",
      confirmPassword: "abc12346", accountType: "OWNER", acceptTerms: true,
    });
    expect(r.success).toBe(false);
  });
});
