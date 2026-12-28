import { describe, expect, it } from "vitest";
import { FakeDb } from "../testing/fake-supabase";
import { getContractDocuments, issueContractDocument, rateText, recordPaperSignature, signContractDocument } from "./contract-docs";

const OWNER = "a0000000-0000-4000-8000-00000000000a";
const C = "55555555-5555-4555-8555-555555555555";
const D = "66666666-6666-4666-8666-666666666666";

function seed(db: FakeDb, over: { ownerAddress?: string | null; tenantAddress?: string | null; area?: number | null } = {}) {
  db.rows("profiles").push({ id: OWNER, full_name: "Nguyễn Văn An", phone: "0901000001", address: "ownerAddress" in over ? over.ownerAddress : "12 Xuân Thủy, Hà Nội" });
  db.rows("properties").push({ id: "p-1", owner_id: OWNER, name: "Nhà trọ Cầu Giấy", address: "25 ngõ 165 Cầu Giấy", ward: null, district: "Cầu Giấy", province: "Hà Nội" });
  db.rows("buildings").push({ id: "b-1", owner_id: OWNER, name: "Tòa A" });
  db.rows("rooms").push({ id: "room-1", owner_id: OWNER, code: "A201", area_m2: "area" in over ? over.area : 22.5, max_occupants: 3, property_id: "p-1", building_id: "b-1", floor_id: null });
  db.rows("tenants").push({ id: "t-1", owner_id: OWNER, full_name: "Trần Thu Hà", phone: "0987000201", permanent_address: "tenantAddress" in over ? over.tenantAddress : "Vĩnh Phúc", date_of_birth: null, id_number_last4: "2345" });
  db.rows("contract_tenants").push({ owner_id: OWNER, contract_id: C, tenant_id: "t-1", is_primary: true, left_at: null });
  db.rows("rental_contracts").push({
    id: C, owner_id: OWNER, room_id: "room-1", contract_no: "HD-2026-0007", primary_tenant_id: "t-1", start_date: "2027-01-01", end_date: "2027-12-31",
    rent_amount: 3_200_000, deposit_amount: 3_200_000, billing_day: 5, payment_due_days: 5, terms: null, deposit_refund_days: 15, notice_days: 30, payment_method: "bank_transfer",
  });
  db.rows("bank_accounts").push({ owner_id: OWNER, bank_name: "Vietcombank", account_number: "0123456789", account_name: "NGUYEN VAN AN", is_default: true });
  db.rows("utility_rates").push({ owner_id: OWNER, property_id: null, utility_type: "electricity", pricing_model: "flat", unit_price_amount: 3500, tiers: null, effective_from: "2026-01-01", effective_to: null });
}

describe("rateText", () => {
  it("flat, tiered and missing rates read as a sentence", () => {
    expect(rateText({ pricing_model: "flat", unit_price_amount: 3500, tiers: null } as never, "electricity")).toBe("3.500 đ/kWh");
    expect(
      rateText({ pricing_model: "tiered", unit_price_amount: null, tiers: [{ from: 0, to: 50, unit_price_amount: 1984 }, { from: 50, to: null, unit_price_amount: 2050 }] } as never, "electricity"),
    ).toBe("bậc thang: 0–50 kWh 1.984 đ; từ 50 kWh 2.050 đ");
    expect(rateText(undefined, "water")).toBe("theo đơn giá ghi trên phiếu báo hằng tháng");
  });
});

describe("issueContractDocument", () => {
  it("builds the document from the records and lets the database number and hash it", async () => {
    const db = new FakeDb();
    seed(db);
    db.rpcHandlers.issue_contract_document = () => ({ data: D, error: null });
    const r = await issueContractDocument(db.client(), OWNER, { contractId: C });
    expect(r).toEqual({ ok: true, data: { id: D } });
    const call = db.rpcCalls.find((x) => x.fn === "issue_contract_document")!;
    expect(call.args.p_kind).toBe("contract");
    const content = call.args.p_content as { contractNo: string; parties: Array<{ fullName: string; address: string }>; sections: Array<{ paragraphs: string[] }> };
    expect(content.contractNo).toBe("HD-2026-0007");
    expect(content.parties.map((p) => p.fullName)).toEqual(["Nguyễn Văn An", "Trần Thu Hà"]);
    const text = content.sections.flatMap((s) => s.paragraphs).join("\n");
    expect(text).toContain("3.500 đ/kWh");
    expect(text).toContain("Vietcombank");
    expect(text).toContain("25 ngõ 165 Cầu Giấy, Cầu Giấy, Hà Nội");
  });

  it("refuses while the law's required items are missing, and says which", async () => {
    const db = new FakeDb();
    seed(db, { ownerAddress: null, tenantAddress: null, area: null });
    const r = await issueContractDocument(db.client(), OWNER, { contractId: C });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.error.code).toBe("VALIDATION_ERROR");
      expect(r.error.message).toContain("Địa chỉ của bên cho thuê");
      expect(r.error.message).toContain("Địa chỉ thường trú của Trần Thu Hà");
      expect(r.error.message).toContain("Diện tích phòng");
    }
    expect(db.rpcCalls.some((x) => x.fn === "issue_contract_document")).toBe(false);
  });

  it("another owner's contract is not found", async () => {
    const db = new FakeDb();
    seed(db);
    const r = await issueContractDocument(db.client(), "b0000000-0000-4000-8000-00000000000b", { contractId: C });
    expect(!r.ok && r.error.code).toBe("NOT_FOUND");
  });
});

describe("signatures", () => {
  it("signing needs the explicit 'I have read and agree'", async () => {
    const db = new FakeDb();
    const r = await signContractDocument(db.client(), { documentId: D, agreed: false as never });
    expect(!r.ok && r.error.code).toBe("VALIDATION_ERROR");
    expect(db.rpcCalls).toHaveLength(0);
  });

  it("a paper scan outside the owner's folder never reaches the database", async () => {
    const db = new FakeDb();
    const r = await recordPaperSignature(db.client(), OWNER, { documentId: D, party: "tenant", tenantId: "77777777-7777-4777-8777-777777777777", evidencePath: "b0000000-0000-4000-8000-00000000000b/x/y.jpg" });
    expect(!r.ok && r.error.code).toBe("VALIDATION_ERROR");
    expect(db.rpcCalls).toHaveLength(0);
  });

  it("a document is fully signed only with the landlord AND the primary renter", async () => {
    const db = new FakeDb();
    seed(db);
    db.rows("contract_documents").push({ id: D, owner_id: OWNER, contract_id: C, version: 1, kind: "contract", content: {}, content_hash: "a".repeat(64), created_at: "2026-12-25T00:00:00Z" });
    db.rows("contract_signatures").push({ id: "s1", owner_id: OWNER, contract_id: C, document_id: D, party: "owner", tenant_id: null, method: "in_app", signer_name: "Nguyễn Văn An", document_hash: "a".repeat(64), evidence_path: null, signed_at: "2026-12-25T01:00:00Z" });
    let docs = await getContractDocuments(db.client(), C);
    expect(docs.ok && docs.data[0]?.fullySigned).toBe(false);
    db.rows("contract_signatures").push({ id: "s2", owner_id: OWNER, contract_id: C, document_id: D, party: "tenant", tenant_id: "t-1", method: "portal", signer_name: "Trần Thu Hà", document_hash: "a".repeat(64), evidence_path: null, signed_at: "2026-12-25T02:00:00Z" });
    docs = await getContractDocuments(db.client(), C);
    expect(docs.ok && docs.data[0]?.fullySigned).toBe(true);
    expect(docs.ok && docs.data[0]?.signatures.map((s) => s.method)).toEqual(["in_app", "portal"]);
  });
});
