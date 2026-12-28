import { describe, expect, it } from "vitest";
import { buildPaymentReminder, formatVND } from "./index";

const base = { tenantName: "Nguyễn Văn An", roomCode: "P101", amount: 3_250_000 };

describe("buildPaymentReminder", () => {
  it("includes room, full name, formatted amount, due date dd/MM/yyyy, bank and transfer content", () => {
    const text = buildPaymentReminder({
      ...base,
      period: "2026-12-01",
      invoiceNo: "HD2612-0001",
      dueDate: "2026-12-05",
      daysLate: 3,
      paymentCode: "SHAB12CD34",
      bank: { bankName: "Vietcombank", bankCode: "VCB", accountNumber: "0123456789", accountName: "NGUYEN VAN CHU" },
    });
    expect(text.split("\n")).toEqual([
      "Chào anh/chị Nguyễn Văn An,",
      `Phòng P101 còn ${formatVND(3_250_000)} tiền phòng tháng 12/2026 (hóa đơn HD2612-0001), hạn đóng 05/12/2026 (đã quá hạn 3 ngày).`,
      "Chuyển khoản: Vietcombank (VCB) · STK 0123456789 · NGUYEN VAN CHU",
      "Nội dung chuyển khoản: SHAB12CD34",
      "Cảm ơn anh/chị!",
    ]);
  });

  it("formats the amount as VND", () => {
    expect(buildPaymentReminder(base)).toContain(formatVND(3_250_000));
    expect(formatVND(3_250_000)).toMatch(/3\.250\.000/);
  });

  it("leaves out lines whose data is missing", () => {
    const text = buildPaymentReminder(base);
    expect(text).toBe(`Chào anh/chị Nguyễn Văn An,\nPhòng P101 còn ${formatVND(3_250_000)} tiền phòng.\nCảm ơn anh/chị!`);
    expect(text).not.toMatch(/hạn đóng|Chuyển khoản|Nội dung/);
  });

  it("does not mention lateness when not overdue", () => {
    const text = buildPaymentReminder({ ...base, dueDate: "2026-12-10", daysLate: 0 });
    expect(text).toContain("hạn đóng 10/12/2026.");
    expect(text).not.toContain("quá hạn");
  });

  it("keeps the bank line readable with partial bank info and skips an empty account number", () => {
    expect(buildPaymentReminder({ ...base, bank: { bankCode: "MB", accountNumber: "999" } })).toContain("Chuyển khoản: MB · STK 999");
    expect(buildPaymentReminder({ ...base, bank: { bankName: "MB", bankCode: "MB", accountNumber: "999" } })).toContain("Chuyển khoản: MB · STK 999");
    expect(buildPaymentReminder({ ...base, bank: { bankName: "MB", accountNumber: "  " } })).not.toContain("Chuyển khoản");
  });

  it("falls back to a polite greeting for a blank name and trims the payment code", () => {
    const text = buildPaymentReminder({ ...base, tenantName: "  ", paymentCode: "  SH1  " });
    expect(text.startsWith("Chào anh/chị,\n")).toBe(true);
    expect(text).toContain("Nội dung chuyển khoản: SH1\n");
  });
});
