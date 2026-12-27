import { describe, expect, it } from "vitest";
import { bankHolderName, foldVietnamese, matchPreview, meterValuesText, rankMatchCandidates, renterCredits, scoreCandidate, serviceCodeOf, VN_BANKS, type MatchCandidate } from "./index";

const base: MatchCandidate = {
  id: "a",
  invoiceNo: "HD-2026-12-001",
  paymentCode: "SH7K2Q9MXA",
  roomCode: "101",
  tenantName: "Nguyễn Thị Lan",
  period: "2026-12-01",
  totalAmount: 3_200_000,
  outstandingAmount: 3_200_000,
};

describe("manual match suggestions", () => {
  it("folds Vietnamese bank content", () => {
    expect(foldVietnamese("Chuyển tiền phòng 101 – Đặng Văn Đức!")).toBe("CHUYEN TIEN PHONG 101 DANG VAN DUC");
  });

  it("payment code wins, even when glued to other text", () => {
    expect(scoreCandidate({ amount: 1, content: "sh7k2q9mxa tien nha" }, base).reasons).toContain("code");
    expect(scoreCandidate({ amount: 1, content: "CK SH7K2Q9MXATIENNHA" }, base).reasons).toContain("code");
  });

  it("room needs its own token (1 is not 101)", () => {
    expect(scoreCandidate({ amount: 1, content: "phong 101 thang 12" }, base).reasons).toEqual(["room"]);
    expect(scoreCandidate({ amount: 1, content: "P101" }, base).reasons).toEqual(["room"]);
    expect(scoreCandidate({ amount: 1, content: "phong 1 thang 101x" }, base).reasons).toEqual([]);
  });

  it("tenant = last two name words; amounts", () => {
    const r = scoreCandidate({ amount: 3_200_000, content: "NGUYEN THI LAN CHUYEN KHOAN" }, base);
    expect(r.reasons).toEqual(["exact_amount", "tenant"]);
    expect(r.score).toBe(75);
    const partial = { ...base, outstandingAmount: 1_000_000 };
    expect(scoreCandidate({ amount: 3_200_000, content: "" }, partial).reasons).toEqual(["total_amount"]);
  });

  it("ranks by score, then older period first", () => {
    const older = { ...base, id: "old", period: "2026-11-01", paymentCode: "SHAAAAAAAA", roomCode: "202", tenantName: "Trần B" };
    const newer = { ...older, id: "new", period: "2026-12-01" };
    const best = { ...base, id: "best" };
    const ranked = rankMatchCandidates({ amount: 3_200_000, content: "SH7K2Q9MXA" }, [newer, older, best]);
    expect(ranked.map((c) => c.id)).toEqual(["best", "old", "new"]);
  });

  it("preview never applies more than outstanding", () => {
    expect(matchPreview(5_000_000, 3_200_000)).toEqual({ applied: 3_200_000, remaining: 0, excess: 1_800_000 });
    expect(matchPreview(1_000_000, 3_200_000)).toEqual({ applied: 1_000_000, remaining: 2_200_000, excess: 0 });
    expect(matchPreview(1_000_000, 0)).toEqual({ applied: 0, remaining: 0, excess: 1_000_000 });
  });
});

describe("setup helpers", () => {
  it("bank list has unique 6-digit BINs", () => {
    expect(VN_BANKS.every((b) => /^\d{6}$/.test(b.bin))).toBe(true);
    expect(new Set(VN_BANKS.map((b) => b.bin)).size).toBe(VN_BANKS.length);
  });

  it("holder name is upper-case ASCII", () => {
    expect(bankHolderName("  Nguyễn   Văn Đức ")).toBe("NGUYEN VAN DUC");
  });

  it("service code slug matches the schema rule", () => {
    expect(serviceCodeOf("Gửi xe máy")).toBe("gui_xe_may");
    expect(serviceCodeOf("Đổ rác!!")).toBe("do_rac");
    expect(serviceCodeOf("???")).toBe("dich_vu");
    expect(serviceCodeOf("a".repeat(40))).toHaveLength(30);
  });
});

describe("money a renter paid too much", () => {
  const mine = [{ id: "i1", paymentCode: "SH7K2Q9MXA" }];
  const event = (content: string, appliedInvoiceIds: string[] = []) => ({ amount: 100_000, content, appliedInvoiceIds });

  it("belongs to the renter whose invoice took the first part", () => {
    expect(renterCredits([event("chuyen tien", ["i1"]), event("chuyen tien", ["other"])], mine)).toHaveLength(1);
    // another renter's invoice took it: the code in the text no longer decides
    expect(renterCredits([event("SH7K2Q9MXA", ["other"])], mine)).toHaveLength(0);
  });

  it("or whose payment code is in the transfer; anything else is nobody's", () => {
    expect(renterCredits([event("CK sh7k2q9mxa thang 12")], mine)).toHaveLength(1);
    expect(renterCredits([event("tien phong 101")], mine)).toHaveLength(0);
  });
});

it("meter values read as one line", () => {
  expect(meterValuesText([{ utility_type: "electricity", value: 1250 }, { utility_type: "water", value: 35 }])).toBe("Điện 1.250 kWh · Nước 35 m³");
});
