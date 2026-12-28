import { describe, expect, it } from "vitest";
import { FakeDb } from "../testing/fake-supabase";
import { grantMyIdConsent, withdrawMyIdConsent } from "./privacy";

describe("CCCD consent in the portal", () => {
  it("grant and withdraw go through their own database functions", async () => {
    const db = new FakeDb();
    db.rpcHandlers.grant_my_id_consent = () => ({ data: 1, error: null });
    db.rpcHandlers.withdraw_my_id_consent = () => ({ data: 2, error: null });
    expect(await grantMyIdConsent(db.client())).toEqual({ ok: true, data: { count: 1 } });
    expect(await withdrawMyIdConsent(db.client())).toEqual({ ok: true, data: { count: 2 } });
    expect(db.rpcCalls.map((c) => c.fn)).toEqual(["grant_my_id_consent", "withdraw_my_id_consent"]);
  });

  it("a database without the update says so instead of failing silently", async () => {
    const db = new FakeDb();
    db.rpcHandlers.withdraw_my_id_consent = () => ({ data: null, error: { code: "PGRST202", message: "Could not find the function" } });
    expect(await withdrawMyIdConsent(db.client())).toMatchObject({ ok: false, error: { code: "NOT_CONFIGURED" } });
  });
});
