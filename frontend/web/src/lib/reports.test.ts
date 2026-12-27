import { describe, expect, it, vi } from "vitest";
import type { ExpenseListItem, InvoiceListItem, PaymentListItem, RoomListItem } from "@smarthost/types";
import { DemoDataSource, DEMO_IDS } from "@smarthost/api-client";
import { buildOwnerReport, CSV_BOM, csvCell, defaultExportRange, periodsBetween, reportCsvRows, reportFileName, toCsv, trimLeadingEmpty } from "./reports";

vi.mock("server-only", () => ({}));
const { loadOwnerReport } = await import("./reports-server");

const room = (id: string, propertyId: string, code: string) =>
  ({ id, property_id: propertyId, code, propertyName: `Khu ${propertyId}`, buildingName: "Tòa A" }) as unknown as RoomListItem;
const inv = (id: string, roomId: string, period: string, total: number, outstanding: number, status = "issued") =>
  ({ id, room_id: roomId, roomCode: roomId.toUpperCase(), propertyName: "", tenantName: "Lan", period, total_amount: total, outstandingAmount: outstanding, status, due_date: null }) as unknown as InvoiceListItem;
const pay = (invoiceId: string, paidAt: string, amount: number, status = "confirmed") => ({ invoice_id: invoiceId, paid_at: paidAt, amount, status }) as unknown as PaymentListItem;

describe("report series", () => {
  it("drops leading empty months only", () => {
    const s = [0, 0, 5, 0, 3].map((v, i) => ({ period: `2026-0${i + 1}-01`, invoicedAmount: v, collectedAmount: 0 }));
    expect(trimLeadingEmpty(s).map((p) => p.period)).toEqual(["2026-03-01", "2026-04-01", "2026-05-01"]);
    expect(trimLeadingEmpty(s.map((p) => ({ ...p, invoicedAmount: 0 })))).toEqual([]);
  });

  it("periods and default range", () => {
    expect(periodsBetween("2026-11-01", "2027-02-01")).toEqual(["2026-11-01", "2026-12-01", "2027-01-01", "2027-02-01"]);
    expect(defaultExportRange(6, new Date("2026-12-16T03:00:00Z"))).toEqual({ from: "2026-07", to: "2026-12" });
  });

  const rooms = [room("r1", "p1", "101"), room("r2", "p1", "102"), room("r3", "p2", "201")];
  const invoices = [
    inv("i1", "r1", "2026-10-01", 3_000_000, 0, "paid"),
    inv("i2", "r1", "2026-11-01", 3_000_000, 1_000_000, "partially_paid"),
    inv("i3", "r2", "2026-11-01", 2_500_000, 2_500_000, "overdue"),
    inv("i4", "r3", "2026-11-01", 4_000_000, 4_000_000),
    inv("i5", "r3", "2026-11-01", 9_999_999, 9_999_999, "void"),
  ];
  // 2026-10-31T18:00Z is 1 Nov in Vietnam → counts in November
  const payments = [pay("i1", "2026-10-05T03:00:00Z", 3_000_000), pay("i2", "2026-10-31T18:00:00Z", 2_000_000), pay("i3", "2026-11-03T03:00:00Z", 100, "reversed")];

  it("sums invoiced/collected per month (VN time), ignores void + reversed, debts per room", () => {
    const r = buildOwnerReport({ invoices, payments, rooms, fromPeriod: "2026-09-01", toPeriod: "2026-11-01" });
    expect(r.months.map((m) => [m.period, m.invoicedAmount, m.collectedAmount])).toEqual([
      ["2026-10-01", 3_000_000, 3_000_000],
      ["2026-11-01", 9_500_000, 2_000_000],
    ]);
    expect(r.totals).toEqual({ invoicedAmount: 12_500_000, collectedAmount: 5_000_000, expenseAmount: 0, profitAmount: 5_000_000, outstandingAmount: 7_500_000 });
    expect(r.debts.map((d) => [d.roomId, d.outstandingAmount, d.overdueInvoices])).toEqual([
      ["r3", 4_000_000, 0],
      ["r2", 2_500_000, 1],
      ["r1", 1_000_000, 0],
    ]);
  });

  const cost = (date: string, amount: number, propertyId: string | null) => ({ id: date + amount, source: "expense", date, amount, propertyId, propertyName: null, roomCode: null, category: "other", note: null }) as ExpenseListItem;
  const expenses = [cost("2026-10-31", 4_000_000, "p1"), cost("2026-11-01", 500_000, null), cost("2026-09-15", 200_000, "p2")];

  it("profit = collected - costs, and a month with only costs is shown", () => {
    const r = buildOwnerReport({ invoices, payments, rooms, expenses, fromPeriod: "2026-09-01", toPeriod: "2026-11-01" });
    expect(r.months.map((m) => [m.period, m.expenseAmount, m.profitAmount])).toEqual([
      ["2026-09-01", 200_000, -200_000],
      ["2026-10-01", 4_000_000, -1_000_000],
      ["2026-11-01", 500_000, 1_500_000],
    ]);
    expect(r.totals.profitAmount).toBe(300_000);
    const csv = toCsv(reportCsvRows(r, { generatedAt: "", demo: false }));
    expect(csv).toContain("Chi phí,Lãi / lỗ");
    expect(csv).toContain(",4000000,-1000000");
  });

  it("costs shared by every khu stay out of a one-khu report, and the file says so", () => {
    const r = buildOwnerReport({ invoices, payments, rooms, expenses, fromPeriod: "2026-09-01", toPeriod: "2026-11-01", propertyId: "p1" });
    expect(r.totals.expenseAmount).toBe(4_000_000);
    expect(toCsv(reportCsvRows(r, { generatedAt: "", demo: false }))).toContain("Chi phí dùng chung");
  });

  it("property filter keeps only that property's rooms", () => {
    const r = buildOwnerReport({ invoices, payments, rooms, fromPeriod: "2026-09-01", toPeriod: "2026-11-01", propertyId: "p2" });
    expect(r.totals).toEqual({ invoicedAmount: 4_000_000, collectedAmount: 0, expenseAmount: 0, profitAmount: 0, outstandingAmount: 4_000_000 });
    expect(r.debts.map((d) => d.roomId)).toEqual(["r3"]);
    expect(r.propertyName).toBe("Khu p2");
  });
});

describe("CSV", () => {
  it("starts with a UTF-8 BOM, uses CRLF and keeps diacritics", () => {
    const csv = toCsv([["Phòng", "Còn nợ"], ["101", 1_000_000]]);
    expect(csv.startsWith(CSV_BOM)).toBe(true);
    expect(csv).toBe(`${CSV_BOM}Phòng,Còn nợ\r\n101,1000000\r\n`);
  });

  it("quotes separators and blocks spreadsheet formulas", () => {
    expect(csvCell('Nguyễn "Lan", P101')).toBe('"Nguyễn ""Lan"", P101"');
    expect(csvCell("=HYPERLINK(\"x\")")).toBe("\"'=HYPERLINK(\"\"x\"\")\"");
    expect(csvCell("+84901")).toBe("'+84901");
    expect(csvCell("@SUM(A1)")).toBe("'@SUM(A1)");
    expect(csvCell(-5)).toBe("-5");
    expect(csvCell(null)).toBe("");
  });

  it("demo export is labelled; file name is ASCII", () => {
    const r = buildOwnerReport({ invoices: [], payments: [], rooms: [], fromPeriod: "2026-07-01", toPeriod: "2026-12-01" });
    expect(reportCsvRows(r, { generatedAt: "16/12/2026", demo: true })[0]?.[0]).toMatch(/DỮ LIỆU MẪU/);
    expect(reportCsvRows(r, { generatedAt: "16/12/2026", demo: false })[0]?.[0]).not.toMatch(/MẪU/);
    expect(reportFileName(r)).toBe("homi-bao-cao-2026-07_2026-12.csv");
  });
});

describe("loadOwnerReport (server)", () => {
  const ds = new DemoDataSource();

  it("validates the range", async () => {
    expect(await loadOwnerReport(ds, DEMO_IDS.owner, { from: "2026-12", to: "2026-01" })).toMatchObject({ ok: false, code: "VALIDATION_ERROR" });
    expect(await loadOwnerReport(ds, DEMO_IDS.owner, { from: "2024-01", to: "2026-12" })).toMatchObject({ ok: false, code: "VALIDATION_ERROR" });
    expect(await loadOwnerReport(ds, DEMO_IDS.owner, { from: "bad", to: "2026-12" })).toMatchObject({ ok: false, code: "VALIDATION_ERROR" });
  });

  it("a property that is not the owner's → NOT_FOUND", async () => {
    expect(await loadOwnerReport(ds, DEMO_IDS.owner, { ...defaultExportRange(6), property: "11111111-1111-4111-8111-111111111111" })).toMatchObject({ ok: false, code: "NOT_FOUND" });
  });

  it("another owner sees nothing of the demo owner's data", async () => {
    const mine = await loadOwnerReport(ds, DEMO_IDS.owner, defaultExportRange(12));
    const other = await loadOwnerReport(ds, "22222222-2222-4222-8222-222222222222", defaultExportRange(12));
    expect(mine.ok && mine.report.totals.invoicedAmount).toBeGreaterThan(0);
    expect(other).toMatchObject({ ok: true, report: { months: [], debts: [], totals: { invoicedAmount: 0, collectedAmount: 0, outstandingAmount: 0 } } });
  });
});
