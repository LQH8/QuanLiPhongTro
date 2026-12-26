import { describe, expect, it } from "vitest";
import { FakeDb } from "../testing/fake-supabase";
import { cancelAmendment, confirmPaperAmendment, listContractAmendments, proposeAmendment, respondAmendment } from "./amendments";
import { terminateContract } from "./index";

const OWNER = "a0000000-0000-4000-8000-00000000000a";
const C = "55555555-5555-4555-8555-555555555555";
const A = "77777777-7777-4777-8777-777777777777";

describe("annex mutations", () => {
  it("proposes with only the fields given; no rent → no rent parameters", async () => {
    const db = new FakeDb();
    db.rpcHandlers.propose_contract_amendment = () => ({ data: A, error: null });
    expect(await proposeAmendment(db.client(), OWNER, { contractId: C, newEndDate: "2028-12-31" })).toEqual({ ok: true, data: { id: A } });
    expect(db.rpcCalls[0]!.args).toEqual({ p_contract_id: C, p_new_end_date: "2028-12-31", p_new_rent_amount: null, p_rent_from: null, p_note: null });
    await proposeAmendment(db.client(), OWNER, { contractId: C, newEndDate: "2028-12-31", newRentAmount: 3_300_000, rentFrom: "2028-01-01", note: "Tăng 10%" });
    expect(db.rpcCalls[1]!.args).toMatchObject({ p_new_rent_amount: 3_300_000, p_rent_from: "2028-01-01", p_note: "Tăng 10%" });
  });

  it("maps database refusals to Vietnamese messages", async () => {
    const db = new FakeDb();
    db.rpcHandlers.propose_contract_amendment = () => ({ data: null, error: { code: "P0001", message: "AMENDMENT_PENDING" } });
    const r = await proposeAmendment(db.client(), OWNER, { contractId: C, newEndDate: "2028-12-31" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.message).toContain("phụ lục chờ người thuê");
  });

  it("renter answers, owner confirms paper or cancels — each through its own function", async () => {
    const db = new FakeDb();
    for (const fn of ["respond_contract_amendment", "confirm_paper_amendment", "cancel_contract_amendment"]) db.rpcHandlers[fn] = () => ({ data: A, error: null });
    await respondAmendment(db.client(), { amendmentId: A, accept: false });
    await confirmPaperAmendment(db.client(), OWNER, { amendmentId: A });
    await cancelAmendment(db.client(), OWNER, { amendmentId: A });
    expect(db.rpcCalls.map((x) => [x.fn, x.args])).toEqual([
      ["respond_contract_amendment", { p_amendment_id: A, p_accept: false }],
      ["confirm_paper_amendment", { p_amendment_id: A }],
      ["cancel_contract_amendment", { p_amendment_id: A }],
    ]);
    expect((await respondAmendment(db.client(), { amendmentId: "x", accept: true })).ok).toBe(false);
  });

  it("lists annexes newest first; a database without the table reads as none", async () => {
    const db = new FakeDb();
    db.rows("contract_amendments").push(
      { id: "a1", contract_id: C, status: "declined", created_at: "2027-01-01T00:00:00Z" },
      { id: "a2", contract_id: C, status: "proposed", created_at: "2027-02-01T00:00:00Z" },
      { id: "a3", contract_id: "other", status: "proposed", created_at: "2027-03-01T00:00:00Z" },
    );
    const r = await listContractAmendments(db.client(), [C]);
    expect(r.ok && r.data.map((x) => x.id)).toEqual(["a2", "a1"]);
    expect(await listContractAmendments(db.client(), [])).toEqual({ ok: true, data: [] });
  });
});

describe("terminateContract (typed)", () => {
  it("mutual agreement keeps the short call; unilateral sends type, ground and notice day", async () => {
    const db = new FakeDb();
    db.rpcHandlers.terminate_rental_contract = () => ({ data: C, error: null });
    await terminateContract(db.client(), OWNER, { contractId: C, terminatedOn: "2027-03-01", reason: "Chuyển đi" });
    expect(db.rpcCalls[0]!.args).toEqual({ p_contract_id: C, p_terminated_on: "2027-03-01", p_reason: "Chuyển đi" });
    await terminateContract(db.client(), OWNER, {
      contractId: C, terminatedOn: "2027-03-01", reason: "Cho thuê lại", terminationType: "owner_unilateral", ground: "sublet", noticeOn: "2027-01-15",
    });
    expect(db.rpcCalls[1]!.args).toMatchObject({ p_type: "owner_unilateral", p_ground: "sublet", p_notice_on: "2027-01-15", p_final_readings: [] });
  });
});
