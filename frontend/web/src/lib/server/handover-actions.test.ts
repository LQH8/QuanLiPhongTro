import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SessionUser } from "@smarthost/types";

/** Handover + deposit settlement actions: capability gate, demo read-only, ownerId from session, file paths scoped. */
const state: { user: SessionUser | null; demo: boolean } = { user: null, demo: false };
const OWNER_ID = "11111111-1111-4111-8111-111111111111";
const OTHER = "99999999-9999-4999-8999-999999999999";
const C = "22222222-2222-4222-8222-222222222222";
const R = "33333333-3333-4333-8333-333333333333";
const F = "44444444-4444-4444-8444-444444444444";

const rpc = vi.fn(async () => ({ data: R, error: null }));
const createSignedUrls = vi.fn(async (paths: string[]) => ({
  data: paths.map((p) => ({ path: p, signedUrl: `https://files.test/${p}`, error: null })),
  error: null,
}));
const fakeClient = {
  rpc,
  storage: { from: () => ({ createSignedUrls }) },
  from: () => {
    const q = { select: () => q, eq: () => q, in: () => q, order: () => q, maybeSingle: async () => ({ data: { id: C, owner_id: OWNER_ID }, error: null }) };
    return q;
  },
};

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/auth/session", () => ({ getSessionUser: async () => state.user }));
vi.mock("@/lib/env", () => ({ isDemoMode: () => state.demo }));
vi.mock("@/lib/supabase/server", () => ({ createSupabaseServerClient: async () => fakeClient }));
vi.mock("@/lib/data", () => ({ getDataSource: async () => ({ listContracts: async () => [], getRoom: async () => null }) }));

const { saveHandoverAction, settleDepositAction, handoverFileUrlsAction } = await import("./handover-actions");

const owner: SessionUser = { id: OWNER_ID, email: null, fullName: "Chủ", roles: ["OWNER"], ownerId: OWNER_ID };
const staff: SessionUser = { id: "55555555-5555-4555-8555-555555555555", email: null, fullName: "NV", roles: ["STAFF"], ownerId: OWNER_ID };
const save = { contractId: C, kind: "move_in", items: [{ name: "Máy lạnh", quantity: 1, condition: "good" }] };

beforeEach(() => {
  state.user = owner;
  state.demo = false;
  rpc.mockClear();
  createSignedUrls.mockClear();
});

describe("handover actions", () => {
  it("signed-out and STAFF users are refused before the database", async () => {
    state.user = null;
    expect(await saveHandoverAction(save)).toMatchObject({ ok: false, error: { code: "UNAUTHENTICATED" } });
    state.user = staff;
    expect(await saveHandoverAction(save)).toMatchObject({ ok: false, error: { code: "FORBIDDEN" } });
    expect(await settleDepositAction({ contractId: C, refundMethod: "cash" })).toMatchObject({ ok: false, error: { code: "FORBIDDEN" } });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("demo mode never writes", async () => {
    state.demo = true;
    expect(await saveHandoverAction(save)).toMatchObject({ ok: false, error: { code: "DEMO_READ_ONLY" } });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("owner saves a draft through save_handover_report", async () => {
    expect(await saveHandoverAction(save)).toEqual({ ok: true, data: { id: R } });
    expect(rpc).toHaveBeenCalledWith("save_handover_report", expect.objectContaining({ p_contract_id: C, p_kind: "move_in" }));
  });

  it("signs URLs only for files under the owner's own folder", async () => {
    const mine = `${OWNER_ID}/${R}/${F}.jpg`;
    const theirs = `${OTHER}/${R}/${F}.jpg`;
    const r = await handoverFileUrlsAction({ paths: [mine, theirs, "../etc/passwd"] });
    expect(r.ok && r.data).toEqual({ [mine]: `https://files.test/${mine}` });
    expect(createSignedUrls).toHaveBeenCalledWith([mine], 300);
  });
});
