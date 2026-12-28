import { describe, expect, it } from "vitest";
import { z } from "zod";
import { contractInputSchema, reportExportSchema, tenantInputSchema } from "./index";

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

  const message = (schema: z.ZodType, input: unknown) => schema.safeParse(input).error?.issues[0]?.message;

  it("a rule without its own message never answers in English", () => {
    expect(message(z.number(), undefined)).toBe("Vui lòng nhập thông tin này");
    expect(message(z.number(), Number.NaN)).toBe("Vui lòng nhập thông tin này");
    expect(message(z.number(), "abc")).toBe("Vui lòng nhập số");
    expect(message(z.number().int(), 1.5)).toBe("Vui lòng nhập số nguyên");
    expect(message(z.enum(["a", "b"]), "c")).toBe("Vui lòng chọn một mục trong danh sách");
    expect(message(z.string().min(1), "")).toBe("Vui lòng nhập thông tin này");
    expect(message(z.string().max(5), "123456")).toBe("Tối đa 5 ký tự");
    expect(message(z.number().min(3), 1)).toBe("Phải từ 3 trở lên");
    expect(message(z.number().positive(), 0)).toBe("Phải lớn hơn 0");
    expect(message(z.array(z.string()).min(1), [])).toBe("Chọn ít nhất 1 mục");
    expect(message(z.string().datetime(), "x")).toBe("Chưa đúng định dạng");
  });

  it("report months left out (opening the print page by hand)", () => {
    expect(message(reportExportSchema, {})).toBe("Vui lòng nhập thông tin này");
  });
});
