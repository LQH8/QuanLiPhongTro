import { describe, expect, it } from "vitest";
import { displayInvoiceStatus, invoiceDaysToDue } from "./index";

// 2026-12-12 10:00 in Vietnam (UTC+7)
const NOW = new Date("2026-12-12T03:00:00Z");

describe("invoiceDaysToDue", () => {
  it("counts VN calendar days", () => {
    expect(invoiceDaysToDue("2026-12-12", NOW)).toBe(0);
    expect(invoiceDaysToDue("2026-12-15", NOW)).toBe(3);
    expect(invoiceDaysToDue("2026-12-10", NOW)).toBe(-2);
    expect(invoiceDaysToDue(null, NOW)).toBeNull();
  });

  it("uses the Vietnam day, not UTC (23:30 UTC on the 11th is already the 12th in VN)", () => {
    expect(invoiceDaysToDue("2026-12-11", new Date("2026-12-11T17:30:00Z"))).toBe(-1);
  });
});

describe("displayInvoiceStatus", () => {
  it("due today is not overdue", () => {
    expect(displayInvoiceStatus({ status: "issued", due_date: "2026-12-12" }, NOW)).toMatchObject({ status: "issued", label: "Chờ thanh toán", overdueDays: 0 });
  });

  it("issued past due shows Quá hạn even before the overdue job runs", () => {
    expect(displayInvoiceStatus({ status: "issued", due_date: "2026-12-10" }, NOW)).toEqual({ status: "overdue", label: "Quá hạn", tone: "danger", overdueDays: 2 });
  });

  it("partially paid past due is overdue", () => {
    expect(displayInvoiceStatus({ status: "partially_paid", due_date: "2026-12-01" }, NOW)).toMatchObject({ status: "overdue", tone: "danger", overdueDays: 11 });
  });

  it("paid is never overdue", () => {
    expect(displayInvoiceStatus({ status: "paid", due_date: "2026-11-01" }, NOW)).toMatchObject({ status: "paid", overdueDays: 0 });
  });

  it("void and draft stay unchanged", () => {
    expect(displayInvoiceStatus({ status: "void", due_date: "2026-11-01" }, NOW).status).toBe("void");
    expect(displayInvoiceStatus({ status: "draft", due_date: "2026-11-01" }, NOW).status).toBe("draft");
  });

  it("stored overdue keeps its day count; no due date means stored status", () => {
    expect(displayInvoiceStatus({ status: "overdue", due_date: "2026-12-05" }, NOW).overdueDays).toBe(7);
    expect(displayInvoiceStatus({ status: "issued", due_date: null }, NOW).status).toBe("issued");
  });
});
