import { describe, expect, it, beforeEach } from "vitest";
import { FakeDb } from "../testing/fake-supabase";
import { ownerOfSepayKey, parseSepayDate, processSepayWebhook, verifySepayAuthorization } from "./sepay";

const OWNER = "owner-a";
const INVOICE = "inv-1";
const CODE = "SH7K2Q9MXA";

function body(over: Record<string, unknown> = {}) {
  return JSON.stringify({
    id: 92704,
    gateway: "Vietcombank",
    transactionDate: "2026-12-07 10:15:00",
    accountNumber: "0011001234567",
    code: null,
    content: `NGUYEN VAN A chuyen tien ${CODE.toLowerCase()} phong 101`,
    transferType: "in",
    transferAmount: 3_000_000,
    accumulated: 19_077_000,
    subAccount: null,
    referenceCode: "MBVCB.3278907687",
    description: "",
    ...over,
  });
}

let db: FakeDb;
beforeEach(() => {
  db = new FakeDb();
  db.tables.bank_accounts = [{ owner_id: OWNER, account_number: "0011001234567" }];
  db.tables.invoices = [{ id: INVOICE, owner_id: OWNER, payment_code: CODE }];
  db.tables.payment_webhook_events = [];
  // mirrors apply_payment(): idempotent per (event, invoice), sets match_status on the event
  db.rpcHandlers.apply_payment = (args, d) => {
    const ev = d.rows("payment_webhook_events").find((e) => e.id === args.p_webhook_event_id);
    const payments = d.rows("payments");
    if (!payments.some((p) => p.event === args.p_webhook_event_id && p.invoice === args.p_invoice_id)) {
      payments.push({ event: args.p_webhook_event_id, invoice: args.p_invoice_id, amount: args.p_amount });
    }
    if (ev) Object.assign(ev, { match_status: "matched", processed_at: "now" });
    return { data: { id: "pay-1" } };
  };
});

describe("verifySepayAuthorization", () => {
  it("accepts the exact key only", () => {
    expect(verifySepayAuthorization("Apikey secret-123", "secret-123")).toBe(true);
    expect(verifySepayAuthorization("apikey  secret-123", "secret-123")).toBe(true);
    expect(verifySepayAuthorization("Apikey secret-12", "secret-123")).toBe(false);
    expect(verifySepayAuthorization("Bearer secret-123", "secret-123")).toBe(false);
    expect(verifySepayAuthorization(null, "secret-123")).toBe(false);
    expect(verifySepayAuthorization("Apikey ", "")).toBe(false);
  });
});

describe("ownerOfSepayKey", () => {
  const key = "k".repeat(43);
  it("asks the database with the hash only and tells an unknown key from a failure", async () => {
    db.rpcHandlers.use_sepay_key = () => ({ data: OWNER });
    expect(await ownerOfSepayKey(db.client(), `Apikey ${key}`)).toEqual({ ownerId: OWNER, failed: false });
    expect(db.rpcCalls[0]!.args.p_key_hash).toMatch(/^[0-9a-f]{64}$/);
    db.rpcHandlers.use_sepay_key = () => ({ data: null });
    expect(await ownerOfSepayKey(db.client(), `Apikey ${key}`)).toEqual({ ownerId: null, failed: false });
    db.rpcHandlers.use_sepay_key = () => ({ error: { code: "PGRST202", message: "missing" } });
    expect(await ownerOfSepayKey(db.client(), `Apikey ${key}`)).toEqual({ ownerId: null, failed: false });
    db.rpcHandlers.use_sepay_key = () => ({ error: { message: "timeout" } });
    expect(await ownerOfSepayKey(db.client(), `Apikey ${key}`)).toEqual({ ownerId: null, failed: true });
  });
  it("does not query for a missing or short key", async () => {
    await ownerOfSepayKey(db.client(), null);
    await ownerOfSepayKey(db.client(), "Apikey short");
    expect(db.rpcCalls).toHaveLength(0);
  });
});

describe("parseSepayDate", () => {
  it("treats offset-less timestamps as Vietnam time", () => {
    expect(parseSepayDate("2026-12-07 10:15:00")).toBe("2026-12-07T03:15:00.000Z");
  });
});

describe("processSepayWebhook", () => {
  it("rejects malformed JSON and payloads", async () => {
    expect((await processSepayWebhook(db.client(), "{oops")).httpStatus).toBe(400);
    expect((await processSepayWebhook(db.client(), JSON.stringify({ id: 1 }))).httpStatus).toBe(400);
  });

  it("matches the payment code and applies the payment once", async () => {
    const r = await processSepayWebhook(db.client(), body());
    expect(r).toMatchObject({ httpStatus: 200, body: { success: true }, matchStatus: "matched" });
    const call = db.rpcCalls.find((c) => c.fn === "apply_payment");
    expect(call?.args).toMatchObject({ p_invoice_id: INVOICE, p_amount: 3_000_000, p_method: "bank_transfer" });
    expect(call?.args.p_paid_at).toBe("2026-12-07T03:15:00.000Z");
  });

  it("is idempotent for duplicate deliveries", async () => {
    await processSepayWebhook(db.client(), body());
    const again = await processSepayWebhook(db.client(), body());
    expect(again).toMatchObject({ httpStatus: 200, duplicate: true });
    expect(db.rows("payment_webhook_events")).toHaveLength(1);
    expect(db.rows("payments")).toHaveLength(1);
    expect(db.rpcCalls.filter((c) => c.fn === "apply_payment")).toHaveLength(1);
  });

  it("finishes a duplicate whose first attempt never completed", async () => {
    db.rpcHandlers.apply_payment = () => ({ error: { message: "connection reset" } });
    expect((await processSepayWebhook(db.client(), body())).httpStatus).toBe(500);
    db.rpcHandlers.apply_payment = (_args, d) => {
      Object.assign(d.rows("payment_webhook_events")[0]!, { match_status: "matched", processed_at: "now" });
      return { data: { id: "pay-1" } };
    };
    const retry = await processSepayWebhook(db.client(), body());
    expect(retry).toMatchObject({ httpStatus: 200, matchStatus: "matched", duplicate: true });
  });

  it("records outgoing transfers as ignored", async () => {
    const r = await processSepayWebhook(db.client(), body({ transferType: "out" }));
    expect(r.matchStatus).toBe("ignored");
    expect(db.rpcCalls).toHaveLength(0);
  });

  it("flags unknown receiving accounts for manual handling", async () => {
    const r = await processSepayWebhook(db.client(), body({ accountNumber: "999999" }));
    expect(r.matchStatus).toBe("manual");
    expect(db.rows("payment_webhook_events")[0]).toMatchObject({ owner_id: null, error: "UNKNOWN_ACCOUNT" });
  });

  it("narrows an account number registered at two banks by the transfer's gateway (S-M2)", async () => {
    db.tables.bank_accounts = [
      { owner_id: OWNER, account_number: "0011001234567", bank_code: "VCB", bank_name: "Vietcombank" },
      { owner_id: "owner-b", account_number: "0011001234567", bank_code: "MB", bank_name: "MB Bank" },
    ];
    const r = await processSepayWebhook(db.client(), body());
    expect(db.rows("payment_webhook_events")[0]).toMatchObject({ owner_id: OWNER });
    expect(r.matchStatus).toBe("matched");
  });

  it("keeps a transfer manual when the gateway cannot tell two owners apart", async () => {
    db.tables.bank_accounts = [
      { owner_id: OWNER, account_number: "0011001234567", bank_code: "VCB", bank_name: "Vietcombank" },
      { owner_id: "owner-b", account_number: "0011001234567", bank_code: "VCB", bank_name: "Vietcombank" },
    ];
    const r = await processSepayWebhook(db.client(), body());
    expect(r.matchStatus).toBe("manual");
    expect(db.rows("payment_webhook_events")[0]).toMatchObject({ owner_id: null, error: "AMBIGUOUS_ACCOUNT" });
  });

  it("prefers the real code over one faked by joined words (B-L2)", async () => {
    // "CASH 12345678" squeezed together contains "SH12345678": the standalone code must win
    const r = await processSepayWebhook(db.client(), body({ code: null, content: `CASH 12345678 ${CODE}` }));
    expect(r.matchStatus).toBe("matched");
  });

  it("leaves transfers without a payment code unmatched", async () => {
    const r = await processSepayWebhook(db.client(), body({ content: "tien phong thang 12" }));
    expect(r.matchStatus).toBe("unmatched");
    expect(db.rpcCalls).toHaveLength(0);
  });

  it("never matches another owner's invoice", async () => {
    db.tables.invoices = [{ id: INVOICE, owner_id: "owner-b", payment_code: CODE }];
    const r = await processSepayWebhook(db.client(), body());
    expect(r.matchStatus).toBe("manual");
    expect(db.rpcCalls).toHaveLength(0);
  });

  describe("with a landlord's own key", () => {
    it("matches that landlord's invoice under a namespaced event id", async () => {
      const r = await processSepayWebhook(db.client(), body(), OWNER);
      expect(r.matchStatus).toBe("matched");
      expect(db.rows("payment_webhook_events")[0]).toMatchObject({ owner_id: OWNER, provider_event_id: `own:${OWNER}:92704` });
    });

    it("drops transfers into an account that is not theirs without storing them", async () => {
      const r = await processSepayWebhook(db.client(), body(), "owner-b");
      expect(r).toMatchObject({ httpStatus: 200, body: { success: true }, matchStatus: "ignored" });
      expect(db.rows("payment_webhook_events")).toHaveLength(0);
      expect(db.rpcCalls).toHaveLength(0);
    });

    it("cannot occupy the id of another landlord's transfer", async () => {
      db.tables.bank_accounts!.push({ owner_id: "owner-b", account_number: "555" });
      await processSepayWebhook(db.client(), body({ accountNumber: "555" }), "owner-b");
      expect((await processSepayWebhook(db.client(), body())).matchStatus).toBe("matched");
    });

    it.each([
      ["platform first", null, OWNER],
      ["own key first", OWNER, null],
    ])("counts a transfer delivered through both keys once (%s)", async (_n, first, second) => {
      await processSepayWebhook(db.client(), body(), first);
      const again = await processSepayWebhook(db.client(), body({ id: 5 }), second);
      expect(again.matchStatus).toBe("ignored");
      expect(db.rows("payments")).toHaveLength(1);
    });

    it("still counts two separate equal transfers sent through the same key", async () => {
      await processSepayWebhook(db.client(), body(), OWNER);
      await processSepayWebhook(db.client(), body({ id: 6 }), OWNER);
      expect(db.rows("payments")).toHaveLength(2);
    });
  });

  it("returns 500 on transient database errors so SePay retries", async () => {
    db.failNext = { table: "payment_webhook_events", error: { message: "timeout" } };
    expect((await processSepayWebhook(db.client(), body())).httpStatus).toBe(500);
  });
});
