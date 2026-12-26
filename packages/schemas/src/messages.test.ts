import { describe, expect, it } from "vitest";
import { contractInputSchema, tenantInputSchema } from "./tenant";

describe("Vietnamese validation messages", () => {
  it("reach the form exactly as written", () => {
    const tenant = tenantInputSchema.safeParse({ fullName: "", phone: "0912345678", idNumber: "001099012345" });
    const messages = tenant.success ? [] : tenant.error.issues.map((i) => i.message);
    expect(messages.join(" | ")).toContain("Họ tên");
    expect(messages).toContain("Cần người thuê ký đồng ý trước khi lưu thông tin CCCD");
  });

  it("contract end date before start", () => {
    const id = "a0000000-0000-4000-8000-00000000000a";
    const r = contractInputSchema.safeParse({
      roomId: id, primaryTenantId: id, startDate: "2026-12-10", endDate: "2026-12-01", rentAmount: 3_000_000, depositAmount: 0, billingDay: 5,
    });
    expect(r.success ? [] : r.error.issues.map((i) => i.message)).toContain("Ngày kết thúc phải sau ngày bắt đầu");
  });
});
