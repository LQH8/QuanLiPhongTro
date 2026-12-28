import { describe, expect, it } from "vitest";
import { auditActionLabel, describeActivity, type ActivityLookup } from "./activity";

const look: ActivityLookup = {
  room: (id) => (id === "r1" ? "101" : undefined),
  invoice: (id) => (id === "i1" ? { no: "HD-0001", roomId: "r1" } : undefined),
  employee: (id) => (id === "e1" ? "Lê Hưng" : undefined),
  contractRoom: (id) => (id === "c1" ? "r1" : undefined),
};
const say = (action: string, after: object | null, before: object | null = null, entity_id: string | null = null, actor_id: string | null = "u1") =>
  describeActivity({ action, actor_id, entity_id, before, after } as never, look)?.replace(/\u00a0/g, " ") ?? null;

describe("auditActionLabel", () => {
  it("says what happened in words; an unknown action stays readable", () => {
    expect(auditActionLabel("invoices.update")).toBe("Sửa hóa đơn");
    expect(auditActionLabel("verification.rejected")).toBe("Từ chối hồ sơ xác minh");
    expect(auditActionLabel("new_table.insert")).toBe("new_table.insert");
  });
});

describe("describeActivity", () => {
  it("names the money, the invoice and the room", () => {
    expect(say("payments.insert", { amount: 1500000, method: "cash", invoice_id: "i1" })).toBe("Ghi nhận 1.500.000 ₫ (tiền mặt) cho hóa đơn HD-0001 phòng 101");
    expect(say("payments.update", { amount: 1500000, status: "reversed", invoice_id: "i1", reverse_reason: "Ghi nhầm" }, { status: "confirmed" })).toBe(
      "Hủy khoản thu 1.500.000 ₫ cho hóa đơn HD-0001 phòng 101. Lý do: Ghi nhầm",
    );
    expect(say("invoices.update", { status: "void", invoice_no: "HD-0001", room_id: "r1", void_reason: "Sai" }, { status: "issued" })).toBe("Hủy hóa đơn HD-0001 phòng 101. Lý do: Sai");
  });
  it("a hand-matched transfer is one line; an automatic one reads as a normal payment", () => {
    const p = { amount: 500000, method: "bank_transfer", invoice_id: "i1", webhook_event_id: "w" };
    expect(say("payments.insert", p)).toMatch(/^Ghép tiền chuyển khoản 500/);
    expect(say("payments.insert", p, null, null, null)).toMatch(/^Ghi nhận 500/);
    expect(say("payment_webhook_events.manual_match", {})).toBeNull();
    expect(say("employees.lock", { reason: "Nghỉ việc" }, null, "e1")).toBe("Khóa Lê Hưng. Lý do: Nghỉ việc");
  });
  it("leaves out the change a payment makes to its invoice, and unknown rows", () => {
    expect(say("invoices.update", { status: "paid", paid_amount: 5, total_amount: 5 }, { status: "issued", paid_amount: 0, total_amount: 5 })).toBeNull();
    expect(say("invoices.update", { status: "issued", invoice_no: "HD-0001", total_amount: 5 }, { status: "draft", total_amount: 5 })).toContain("Phát hành hóa đơn HD-0001");
    expect(say("something.new", {})).toBeNull();
    expect(say("employees.update", null)).toBeNull();
  });
  it("tells recording, correcting and approving a meter apart", () => {
    const r = { room_id: "r1", utility_type: "electricity", period: "2026-12-01", current_value: 150, confirmed_at: null };
    expect(say("utility_readings.insert", r)).toMatch(/^Ghi số điện phòng 101 T12\/26: 150$/);
    expect(say("utility_readings.update", r, { ...r, current_value: 140 })).toMatch(/: 140 thành 150$/);
    expect(say("utility_readings.update", { ...r, confirmed_at: "x" }, r)).toMatch(/^Duyệt số điện phòng 101/);
  });
  it("never shows a full account number", () => {
    const text = say("bank_accounts.insert", { bank_code: "VCB", account_number: "0123456789" });
    expect(text).toBe("Thêm tài khoản nhận tiền VCB đuôi 6789");
  });
  it("repairs: who has it, then the result", () => {
    const m = { room_id: "r1", title: "Rò nước", status: "open", assigned_employee_id: null };
    expect(say("maintenance_requests.update", { ...m, status: "assigned", assigned_employee_id: "e" }, m)).toBe("Giao việc sửa chữa phòng 101: Rò nước");
    expect(say("maintenance_requests.update", { ...m, status: "resolved" }, m)).toContain("Chuyển việc sửa chữa phòng 101: Rò nước sang");
    expect(say("contract_tenants.add", { tenant_id: "t" }, null, "c1")).toBe("Thêm người ở cùng phòng 101");
  });
});
