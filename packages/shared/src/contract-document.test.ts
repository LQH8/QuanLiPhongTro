import { describe, expect, it } from "vitest";
import { buildContractDocument, contractDocumentGaps, type ContractDocInput } from "./contract-document";
import { LEGAL_RULES } from "./legal";

const input = (over: Partial<ContractDocInput> = {}): ContractDocInput => ({
  issuedOn: "2026-12-25",
  contract: {
    contractNo: "HD-2026-0007",
    startDate: "2027-01-01",
    endDate: "2027-12-31",
    rentAmount: 3_200_000,
    depositAmount: 3_200_000,
    billingDay: 5,
    paymentDueDays: 5,
    depositRefundDays: 15,
    noticeDays: 30,
    paymentMethod: "bank_transfer",
    terms: "Không nuôi thú cưng.",
  },
  landlord: { fullName: "Nguyễn Văn An", address: "12 Xuân Thủy, Cầu Giấy, Hà Nội", phone: "0901000001" },
  tenants: [
    { fullName: "Trần Thu Hà", address: "Xã Yên Lạc, Vĩnh Phúc", phone: "0987000201", dateOfBirth: "2003-04-02", idLast4: "2345", isPrimary: true },
    { fullName: "Lê Mai", address: "Nam Định", phone: null, dateOfBirth: null, idLast4: null, isPrimary: false },
  ],
  premises: {
    propertyName: "Nhà trọ Cầu Giấy",
    address: "25 ngõ 165 Cầu Giấy",
    province: "Hà Nội",
    buildingName: "Tòa A",
    floorName: "Tầng 2",
    roomCode: "A201",
    areaM2: 22.5,
    maxOccupants: 3,
    assets: [{ name: "Điều hòa", quantity: 1, condition: "Tốt" }],
  },
  money: {
    bank: { bankName: "Vietcombank", accountNumber: "0123456789", accountName: "NGUYEN VAN AN" },
    electricity: "3.500 đ/kWh",
    water: "100.000 đ/người/tháng",
    services: [{ name: "Internet", amount: 100_000 }],
  },
  ...over,
});

describe("contractDocumentGaps", () => {
  it("names what the law requires before a contract can be issued (Đ.163 k1–2)", () => {
    expect(contractDocumentGaps(input())).toEqual([]);
    const gaps = contractDocumentGaps(
      input({
        landlord: { fullName: "Nguyễn Văn An", address: null, phone: null },
        tenants: [{ fullName: "Trần Thu Hà", address: "  ", phone: null, dateOfBirth: null, idLast4: null, isPrimary: true }],
        premises: { ...input().premises, areaM2: null },
      }),
    );
    expect(gaps).toEqual(["Địa chỉ của bên cho thuê", "Địa chỉ thường trú của Trần Thu Hà", "Diện tích phòng"]);
  });
});

describe("buildContractDocument", () => {
  const doc = buildContractDocument(input());
  const text = doc.sections.flatMap((s) => [s.heading, ...s.paragraphs]).join("\n");

  it("is deterministic — the database hashes exactly this JSON", () => {
    expect(buildContractDocument(input())).toEqual(doc);
  });

  it("has the parties with names and addresses, landlord first; only the last 4 CCCD digits", () => {
    expect(doc.parties.map((p) => [p.role, p.fullName, p.address])).toEqual([
      ["Bên cho thuê", "Nguyễn Văn An", "12 Xuân Thủy, Cầu Giấy, Hà Nội"],
      ["Bên thuê", "Trần Thu Hà", "Xã Yên Lạc, Vĩnh Phúc"],
      ["Người ở cùng", "Lê Mai", "Nam Định"],
    ]);
    expect(doc.parties[1]?.idLast4).toBe("2345");
    expect(JSON.stringify(doc)).not.toMatch(/\d{12}/); // never a full CCCD number
  });

  it("covers every item of Luật Nhà ở 2023 Đ.163, in order", () => {
    expect(doc.sections.map((s) => s.heading)).toEqual([
      "Điều 1. Nhà ở cho thuê",
      "Điều 2. Giá thuê, tiền đặt cọc và phương thức thanh toán",
      "Điều 3. Thời hạn thuê và thời điểm giao nhận nhà",
      "Điều 4. Quyền và nghĩa vụ của bên cho thuê",
      "Điều 5. Quyền và nghĩa vụ của bên thuê",
      "Điều 6. Chấm dứt hợp đồng",
      "Điều 7. Phòng cháy, chữa cháy và an ninh trật tự",
      "Điều 8. Dữ liệu cá nhân",
      "Điều 9. Cam kết của các bên",
      "Điều 10. Thỏa thuận khác",
      "Điều 11. Giải quyết tranh chấp",
      "Điều 12. Hiệu lực của hợp đồng",
    ]);
  });

  it("prints the agreed money, dates, notice and deposit refund terms", () => {
    expect(text).toContain("3.200.000");
    expect(text).toContain("22,5 m²");
    expect(text).toContain("01/01/2027");
    expect(text).toContain("31/12/2027");
    expect(text).toContain("Vietcombank");
    expect(text).toContain("0123456789");
    expect(text).toContain("trong 15 ngày");
    expect(text).toContain("ít nhất 30 ngày");
    expect(text).toContain("3.500 đ/kWh");
    expect(text).toContain("Không nuôi thú cưng.");
    expect(text).toContain("Điều hòa");
    expect(doc.place).toBe("Hà Nội");
    expect(doc.contractNo).toBe("HD-2026-0007");
  });

  it("names the legal basis and says it is a template, not legal advice", () => {
    expect(doc.legalBasis).toEqual(expect.arrayContaining([LEGAL_RULES.housingLaw, LEGAL_RULES.civilCode]));
    expect(doc.disclaimer).toMatch(/không thay thế tư vấn pháp lý/);
  });

  it("no extra terms → the clause says so instead of an empty heading", () => {
    const d = buildContractDocument(input({ contract: { ...input().contract, terms: null } }));
    expect(d.sections[9]?.paragraphs).toEqual(["Không có thỏa thuận khác."]);
  });

  it("cash only → no bank account is printed", () => {
    const d = buildContractDocument(input({ contract: { ...input().contract, paymentMethod: "cash" }, money: { ...input().money, bank: null } }));
    const t = d.sections[1]!.paragraphs.join("\n");
    expect(t).toContain("tiền mặt");
    expect(t).not.toContain("Vietcombank");
  });
});
