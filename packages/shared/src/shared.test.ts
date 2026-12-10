import { describe, expect, it } from "vitest";
import {
  addMonthsToPeriod,
  buildVietQrPayload,
  calcConsumption,
  calcProratedRent,
  calcUtilityCost,
  can,
  crc16ccitt,
  extractPaymentCode,
  formatVND,
  generatePaymentCode,
  homePathFor,
  outstandingOf,
  parseTlv,
  periodOf,
  summarizeInvoice,
  toQrAscii,
} from "./index";

describe("money", () => {
  it("formats VND without decimals", () => {
    expect(formatVND(1500000).replace(/\s/g, " ")).toMatch(/1\.500\.000/);
  });
});

describe("dates", () => {
  it("uses Vietnam time for the billing period", () => {
    // 2026-11-30T18:00Z is 2026-12-01 01:00 in Vietnam
    expect(periodOf(new Date("2026-11-30T18:00:00Z"))).toBe("2026-12-01");
  });
  it("shifts periods across years", () => {
    expect(addMonthsToPeriod("2026-11-01", 3)).toBe("2027-02-01");
    expect(addMonthsToPeriod("2026-01-01", -1)).toBe("2025-12-01");
  });
});

describe("vietqr", () => {
  it("crc check value", () => expect(crc16ccitt("123456789")).toBe("29B1"));
  it("builds a dynamic payload", () => {
    const p = buildVietQrPayload({
      bankBin: "970436",
      accountNo: "0011001234567",
      amount: 3500000,
      purpose: "SH7K2Q9MXA",
    });
    expect(p).toBe(
      "00020101021238570010A00000072701270006970436011300110012345670208QRIBFTTA5303704540735000005802VN62140810SH7K2Q9MXA630422BF",
    );
    expect(parseTlv(p)["54"]).toBe("3500000");
  });
  it("rejects decimal amounts", () =>
    expect(() => buildVietQrPayload({ bankBin: "970436", accountNo: "123456", amount: 10.5 })).toThrow());
  it("strips diacritics", () => expect(toQrAscii("Tiền phòng Đặng")).toBe("Tien phong Dang"));
});

describe("payment code", () => {
  it("generates SH + 8 crockford chars", () => {
    const code = generatePaymentCode((n) => Uint8Array.from({ length: n }, (_, i) => i * 7));
    expect(code).toMatch(/^SH[0-9A-HJKMNP-TV-Z]{8}$/);
  });
  it("extracts from noisy bank content", () => {
    expect(extractPaymentCode("NGUYEN VAN A chuyen tien sh7k2q9mxa phong 101")).toBe("SH7K2Q9MXA");
    expect(extractPaymentCode("tien phong thang 12")).toBeNull();
  });
});

describe("billing", () => {
  const tiers = {
    pricing_model: "tiered" as const,
    unit_price_amount: null,
    tiers: [
      { from: 0, to: 50, unit_price_amount: 1984 },
      { from: 50, to: 100, unit_price_amount: 2050 },
      { from: 100, to: null, unit_price_amount: 2380 },
    ],
  };
  it("computes tiered electricity", () => {
    expect(calcUtilityCost(120, tiers)).toBe(50 * 1984 + 50 * 2050 + 20 * 2380);
  });
  it("computes flat water", () => {
    expect(calcUtilityCost(7.5, { pricing_model: "flat", unit_price_amount: 18000, tiers: null })).toBe(135000);
  });
  it("rejects negative consumption unless meter reset", () => {
    expect(() => calcConsumption({ previous_value: 100, current_value: 90, meter_reset: false })).toThrow();
    expect(calcConsumption({ previous_value: 100, current_value: 90, meter_reset: true })).toBe(90);
  });
  it("prorates rent by days", () => {
    expect(calcProratedRent(3_000_000, "2026-11-01", "2026-11-16", "2026-11-30")).toBe(1_500_000);
    expect(calcProratedRent(3_000_000, "2026-11-01", "2026-11-01", "2026-11-30")).toBe(3_000_000);
  });
  it("summarizes with discount", () => {
    const s = summarizeInvoice([
      { item_type: "rent", description: "Tiền phòng", quantity: 1, unit_price_amount: 3_000_000, amount: 3_000_000 },
      { item_type: "discount", description: "Giảm giá", quantity: 1, unit_price_amount: -100_000, amount: -100_000 },
    ]);
    expect(s).toEqual({ subtotal_amount: 3_000_000, discount_amount: 100_000, total_amount: 2_900_000 });
  });
  it("outstanding ignores void and draft", () => {
    expect(outstandingOf({ total_amount: 100, paid_amount: 40, status: "partially_paid" })).toBe(60);
    expect(outstandingOf({ total_amount: 100, paid_amount: 0, status: "void" })).toBe(0);
  });
});

describe("permissions", () => {
  it("gates by role", () => {
    expect(can(["STAFF"], "employee.manage")).toBe(false);
    expect(can(["OWNER"], "employee.manage")).toBe(true);
    expect(can(["TENANT"], "portal.view")).toBe(true);
    expect(homePathFor(["MANAGER"])).toBe("/dashboard");
    expect(homePathFor([])).toBe("/onboarding");
  });
});
