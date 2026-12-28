import { describe, expect, it } from "vitest";
import {
  cashPaymentSchema,
  contractInputSchema,
  invitationAcceptSchema,
  roomUpdateSchema,
  signUpSchema,
  tenantInputSchema,
  tenantInviteSchema,
  tenantUpdateSchema,
  utilityReadingInputSchema,
} from "./index";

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
  it("sign up account types: owner, tenant, invited employee — never a privileged role", () => {
    const base = { fullName: "Trần B", email: "b@example.com", phone: "0987654321", password: "abc12345", confirmPassword: "abc12345", acceptTerms: true };
    for (const accountType of ["OWNER", "TENANT", "EMPLOYEE"]) expect(signUpSchema.safeParse({ ...base, accountType }).success).toBe(true);
    for (const accountType of ["SUPER_ADMIN", "MANAGER", "STAFF", ""]) expect(signUpSchema.safeParse({ ...base, accountType }).success).toBe(false);
  });

  const ID = "11111111-1111-4111-8111-111111111111";

  it("edit schemas wrap the create schema and keep its rules", () => {
    const base = { fullName: "Lê Văn A", phone: "0912345678" };
    expect(tenantUpdateSchema.safeParse({ tenantId: ID, data: base }).success).toBe(true);
    // a new CCCD on edit still needs consent
    expect(tenantUpdateSchema.safeParse({ tenantId: ID, data: { ...base, idNumber: "001099012345" } }).success).toBe(false);
    expect(tenantUpdateSchema.safeParse({ tenantId: "x", data: base }).success).toBe(false);
    const room = { buildingId: ID, code: "A101", baseRentAmount: 3_000_000, depositAmount: 3_000_000, maxOccupants: 2 };
    expect(roomUpdateSchema.safeParse({ roomId: ID, data: room }).success).toBe(true);
    expect(roomUpdateSchema.safeParse({ roomId: ID, data: { ...room, baseRentAmount: -1 } }).success).toBe(false);
  });

  it("tenant invitation normalises the email; acceptance only knows two kinds", () => {
    const r = tenantInviteSchema.safeParse({ tenantId: ID, email: "  Ha.Tran@Example.COM " });
    expect(r.success && r.data.email).toBe("ha.tran@example.com");
    expect(tenantInviteSchema.safeParse({ tenantId: ID, email: "not-an-email" }).success).toBe(false);
    expect(invitationAcceptSchema.safeParse({ kind: "tenant", invitationId: ID }).success).toBe(true);
    expect(invitationAcceptSchema.safeParse({ kind: "owner", invitationId: ID }).success).toBe(false);
  });
});
