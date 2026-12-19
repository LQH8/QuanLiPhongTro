/**
 * Regression tests for the business-logic defects listed in docs/DEEP_AUDIT.md (B-*).
 */
import { describe, expect, it } from "vitest";
import {
  addMonthsToDate,
  bankMatchesGateway,
  detectUsageAnomaly,
  displayContractStatus,
  displayInvoiceStatus,
  extendEndDate,
  extractPaymentCode,
  isPaymentCode,
} from "./index";

// 2026-12-18 10:00 in Asia/Ho_Chi_Minh
const NOW = new Date("2026-12-18T03:00:00Z");

describe("extendEndDate (inclusive contract end, B-H2)", () => {
  it("keeps month-end contracts on the month end", () => {
    expect(extendEndDate("2026-06-30", 6)).toBe("2026-12-31");
    expect(extendEndDate("2026-04-30", 6)).toBe("2026-10-31");
    expect(extendEndDate("2026-11-30", 1)).toBe("2026-12-31");
  });
  it("handles February and leap years", () => {
    expect(extendEndDate("2027-02-28", 12)).toBe("2028-02-29");
    expect(extendEndDate("2028-02-29", 12)).toBe("2029-02-28");
    expect(extendEndDate("2026-01-31", 1)).toBe("2026-02-28");
  });
  it("adds whole months for mid-month ends", () => {
    expect(extendEndDate("2026-01-15", 1)).toBe("2026-02-15");
    expect(extendEndDate("2026-12-14", 12)).toBe("2027-12-14");
  });
  it("addMonthsToDate clamps to the month's last day", () => {
    expect(addMonthsToDate("2026-01-31", 1)).toBe("2026-02-28");
    expect(addMonthsToDate("2026-11-30", 2)).toBe("2027-01-30");
  });
});

describe("displayInvoiceStatus (B-L1)", () => {
  it("never shows a settled (0 đ) invoice as overdue", () => {
    const zero = { status: "issued" as const, due_date: "2026-12-01", total_amount: 0, paid_amount: 0 };
    expect(displayInvoiceStatus(zero, NOW).status).toBe("issued");
  });
  it("still flags an unpaid invoice past its due date", () => {
    const owed = { status: "partially_paid" as const, due_date: "2026-12-17", total_amount: 100, paid_amount: 40 };
    expect(displayInvoiceStatus(owed, NOW)).toMatchObject({ status: "overdue", overdueDays: 1 });
  });
  it("is due today, not late, on the due date (VN calendar day)", () => {
    expect(displayInvoiceStatus({ status: "issued", due_date: "2026-12-18" }, NOW).status).toBe("issued");
  });
});

describe("displayContractStatus", () => {
  it("shows an active contract past its end date as expired", () => {
    expect(displayContractStatus({ status: "active", end_date: "2026-10-31" }, NOW)).toBe("expired");
  });
  it("keeps the last day active (end date is inclusive)", () => {
    expect(displayContractStatus({ status: "active", end_date: "2026-12-18" }, NOW)).toBe("active");
  });
  it("leaves other statuses unchanged", () => {
    expect(displayContractStatus({ status: "terminated", end_date: "2026-10-31" }, NOW)).toBe("terminated");
  });
});

describe("detectUsageAnomaly uses the billed consumption (B-M6)", () => {
  const base = { utilityType: "electricity" as const, previousValue: 1000 };
  it("judges a replaced meter on its own reading", () => {
    // bills 1.200 kWh — must be flagged against last month's 110, not seen as +200
    expect(detectUsageAnomaly({ ...base, currentValue: 1200, meterReset: true, previousUsage: 110 })?.kind).toBe("spike");
  });
  it("accepts a normal first month on a new meter", () => {
    expect(detectUsageAnomaly({ ...base, currentValue: 100, meterReset: true, previousUsage: 110, occupied: true })).toBeNull();
  });
});

describe("payment codes (B-L2)", () => {
  it("prefers a code that stands as its own token", () => {
    expect(extractPaymentCode("CASH 12345678 SH7K2Q9MXA")).toBe("SH7K2Q9MXA");
    expect(extractPaymentCode("ck sh7k2q9mxa phong A101")).toBe("SH7K2Q9MXA");
  });
  it("still finds a code the bank split with spaces or dashes", () => {
    expect(extractPaymentCode("NGUYEN VAN A SH 7K2Q-9MXA")).toBe("SH7K2Q9MXA");
  });
  it("returns null when there is no code", () => {
    expect(extractPaymentCode("chuyen tien phong")).toBeNull();
  });
  it("isPaymentCode accepts exactly one code", () => {
    expect(isPaymentCode("SH7K2Q9MXA")).toBe(true);
    expect(isPaymentCode(" sh7k2q9mxa ")).toBe(true);
    expect(isPaymentCode("XSH7K2Q9MXA1")).toBe(false);
    expect(isPaymentCode("SH7K2Q9MX")).toBe(false);
    expect(isPaymentCode(null)).toBe(false);
  });
});

describe("bankMatchesGateway (S-M2)", () => {
  const vcb = { bank_code: "VCB", bank_name: "Vietcombank" };
  const mb = { bank_code: "MB", bank_name: "MB Bank" };
  it("matches SePay gateway names to the registered bank", () => {
    expect(bankMatchesGateway("Vietcombank", vcb)).toBe(true);
    expect(bankMatchesGateway("MBBank", mb)).toBe(true);
    expect(bankMatchesGateway("VCB", vcb)).toBe(true);
  });
  it("does not match another bank or an empty gateway", () => {
    expect(bankMatchesGateway("MBBank", vcb)).toBe(false);
    expect(bankMatchesGateway("", vcb)).toBe(false);
    expect(bankMatchesGateway(undefined, vcb)).toBe(false);
  });
});
