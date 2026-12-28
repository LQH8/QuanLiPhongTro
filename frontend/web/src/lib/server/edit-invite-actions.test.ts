import { createHmac } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SessionUser } from "@smarthost/types";

/**
 * Edit forms (property / room / renter), renter invitations and owner verification, exercised through the real
 * server actions with a fake RLS client. The fake stores which owner each row belongs to, so a forged id from another
 * owner behaves like RLS + the `owner_id` filter would: nothing matches → NOT_FOUND, nothing written.
 */
const OWNER_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_OWNER = "33333333-3333-4333-8333-333333333333";
const PROPERTY_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const ROOM_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const TENANT_ID = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const FOREIGN_ROOM_ID = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const BUILDING_ID = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
const HMAC_KEY = "k".repeat(32);

type Call = { table: string; op: "select" | "insert" | "update"; payload?: Record<string, unknown>; filters: Array<[string, unknown]> };

const state: { user: SessionUser | null; demo: boolean; hmacKey: string | undefined; calls: Call[]; rpcCalls: Array<[string, unknown]> } = {
  user: null,
  demo: false,
  hmacKey: HMAC_KEY,
  calls: [],
  rpcCalls: [],
};

/** Which owner each existing row belongs to (what RLS would see). */
const ROW_OWNER: Record<string, string> = {
  [PROPERTY_ID]: OWNER_ID,
  [ROOM_ID]: OWNER_ID,
  [TENANT_ID]: OWNER_ID,
  [FOREIGN_ROOM_ID]: OTHER_OWNER,
};

function resolve(call: Call): { data: unknown; error: null } {
  if (call.op === "insert") return { data: { id: "99999999-9999-4999-8999-999999999999" }, error: null };
  const id = call.filters.find(([k]) => k === "id")?.[1] as string | undefined;
  const owner = call.filters.find(([k]) => k === "owner_id")?.[1];
  const visible = id && ROW_OWNER[id] === owner && owner === state.user?.ownerId;
  return { data: visible ? { id } : null, error: null };
}

const fakeClient = {
  from(table: string) {
    const call: Call = { table, op: "select", filters: [] };
    state.calls.push(call);
    const q = {
      insert: (p: Record<string, unknown>) => ((call.op = "insert"), (call.payload = p), q),
      update: (p: Record<string, unknown>) => ((call.op = "update"), (call.payload = p), q),
      select: () => q,
      eq: (k: string, v: unknown) => (call.filters.push([k, v]), q),
      single: async () => resolve(call),
      maybeSingle: async () => resolve(call),
    };
    return q;
  },
  rpc: async (fn: string, args: unknown) => {
    state.rpcCalls.push([fn, args]);
    return { data: "22222222-2222-4222-8222-222222222222", error: null };
  },
};

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ host: "homi.test", "x-forwarded-proto": "https" }) }));
vi.mock("@/lib/auth/session", () => ({ getSessionUser: async () => state.user }));
vi.mock("@/lib/env", () => ({ isDemoMode: () => state.demo, serverEnv: () => ({ ID_NUMBER_HMAC_KEY: state.hmacKey }) }));
vi.mock("@/lib/supabase/server", () => ({ createSupabaseServerClient: async () => fakeClient }));

const { updatePropertyAction, updateRoomAction, updateTenantAction, inviteTenantAccountAction, submitOwnerVerificationAction } =
  await import("./owner-actions");
const { acceptInvitationAction } = await import("./invitation-actions");

const owner: SessionUser = { id: OWNER_ID, email: "o@homi.test", fullName: "Chủ", roles: ["OWNER"], ownerId: OWNER_ID };
const manager: SessionUser = { id: "66666666-6666-4666-8666-666666666666", email: null, fullName: "QL", roles: ["MANAGER"], ownerId: OWNER_ID };
const staff: SessionUser = { ...manager, roles: ["STAFF"] };
const renter: SessionUser = { id: "77777777-7777-4777-8777-777777777777", email: null, fullName: "Thuê", roles: ["TENANT"], ownerId: null };

const property = { name: "Khu trọ Hòa Bình", address: "12 Lê Lợi", province: "Đà Nẵng" };
const room = { buildingId: BUILDING_ID, code: "A101", baseRentAmount: 3_000_000, depositAmount: 3_000_000, maxOccupants: 2 };
const renterData = { fullName: "Lê Văn A", phone: "0912345678" };
const RAW_CCCD = "001099012345";

const writes = () => state.calls.filter((c) => c.op !== "select");

beforeEach(() => {
  state.user = owner;
  state.demo = false;
  state.hmacKey = HMAC_KEY;
  state.calls = [];
  state.rpcCalls = [];
});

describe("guard order for every edit action", () => {
  const cases = [
    ["updatePropertyAction", () => updatePropertyAction({ propertyId: PROPERTY_ID, data: property })],
    ["updateRoomAction", () => updateRoomAction({ roomId: ROOM_ID, data: room })],
    ["updateTenantAction", () => updateTenantAction({ tenantId: TENANT_ID, data: renterData })],
  ] as const;

  it.each(cases)("%s: no session → UNAUTHENTICATED, nothing touched", async (_name, call) => {
    state.user = null;
    expect(await call()).toMatchObject({ ok: false, error: { code: "UNAUTHENTICATED" } });
    expect(state.calls).toEqual([]);
  });

  it.each(cases)("%s: renter and staff → FORBIDDEN", async (_name, call) => {
    for (const u of [renter, staff]) {
      state.user = u;
      expect(await call()).toMatchObject({ ok: false, error: { code: "FORBIDDEN" } });
    }
    expect(state.calls).toEqual([]);
  });

  it.each(cases)("%s: demo mode → DEMO_READ_ONLY, nothing written", async (_name, call) => {
    state.demo = true;
    expect(await call()).toMatchObject({ ok: false, error: { code: "DEMO_READ_ONLY" } });
    expect(state.calls).toEqual([]);
  });

  it("manager may edit (OWNER/MANAGER capability), filtered by the employer's owner id", async () => {
    state.user = manager;
    expect(await updateRoomAction({ roomId: ROOM_ID, data: room })).toEqual({ ok: true, data: { id: ROOM_ID } });
    expect(writes()[0]?.filters).toContainEqual(["owner_id", OWNER_ID]);
  });
});

describe("updatePropertyAction", () => {
  it("updates only the caller's row, scoped by the session owner id", async () => {
    expect(await updatePropertyAction({ propertyId: PROPERTY_ID, data: property })).toEqual({ ok: true, data: { id: PROPERTY_ID } });
    const [w] = writes();
    expect(w).toMatchObject({ table: "properties", op: "update" });
    expect(w?.filters).toEqual([["owner_id", OWNER_ID], ["id", PROPERTY_ID]]);
  });

  it("ignores a client-supplied owner id (stripped by the schema; the filter uses the session)", async () => {
    const r = await updatePropertyAction({ propertyId: PROPERTY_ID, ownerId: OTHER_OWNER, data: { ...property, owner_id: OTHER_OWNER } });
    expect(r.ok).toBe(true);
    const [w] = writes();
    expect(w?.payload).not.toHaveProperty("owner_id");
    expect(w?.filters).toContainEqual(["owner_id", OWNER_ID]);
    expect(JSON.stringify(w)).not.toContain(OTHER_OWNER);
  });

  it("returns per-field validation errors before any write", async () => {
    const r = await updatePropertyAction({ propertyId: PROPERTY_ID, data: { ...property, name: "" } });
    expect(r).toMatchObject({ ok: false, error: { code: "VALIDATION_ERROR" } });
    if (!r.ok) expect(r.error.fieldErrors?.["data.name"]?.length).toBeGreaterThan(0);
    expect(await updatePropertyAction({ propertyId: "not-a-uuid", data: property })).toMatchObject({ ok: false, error: { code: "VALIDATION_ERROR" } });
    expect(state.calls).toEqual([]);
  });
});

describe("updateRoomAction", () => {
  it("never moves the room to another building/property and never rewrites owner_id", async () => {
    expect((await updateRoomAction({ roomId: ROOM_ID, data: room })).ok).toBe(true);
    const [w] = writes();
    expect(w).toMatchObject({ table: "rooms", op: "update" });
    for (const k of ["owner_id", "building_id", "property_id", "status"]) expect(w?.payload).not.toHaveProperty(k);
    expect(w?.payload).toMatchObject({ code: "A101", base_rent_amount: 3_000_000 });
  });

  it("another owner's room id matches nothing → NOT_FOUND", async () => {
    expect(await updateRoomAction({ roomId: FOREIGN_ROOM_ID, data: room })).toMatchObject({ ok: false, error: { code: "NOT_FOUND" } });
  });

  it("rejects negative money before writing", async () => {
    expect(await updateRoomAction({ roomId: ROOM_ID, data: { ...room, baseRentAmount: -1 } })).toMatchObject({ ok: false, error: { code: "VALIDATION_ERROR" } });
    expect(state.calls).toEqual([]);
  });
});

describe("updateTenantAction — CCCD privacy", () => {
  it("an empty CCCD field keeps the stored hash/last4 untouched", async () => {
    expect((await updateTenantAction({ tenantId: TENANT_ID, data: renterData })).ok).toBe(true);
    const [w] = writes();
    expect(w).toMatchObject({ table: "tenants", op: "update" });
    for (const k of ["id_number_hash", "id_number_last4", "id_consent_at"]) expect(w?.payload).not.toHaveProperty(k);
  });

  it("a new number is re-hashed server-side (HMAC) — only hash + last4 are stored, and only the id is returned", async () => {
    const r = await updateTenantAction({ tenantId: TENANT_ID, data: { ...renterData, idNumber: RAW_CCCD, idConsent: true } });
    expect(r).toEqual({ ok: true, data: { id: TENANT_ID } });
    const [w] = writes();
    expect(w?.payload).toMatchObject({
      id_number_hash: createHmac("sha256", HMAC_KEY).update(RAW_CCCD).digest("hex"),
      id_number_last4: "2345",
    });
    expect(typeof w?.payload?.id_consent_at).toBe("string");
    // the raw number is never written anywhere nor echoed back to the browser
    expect(JSON.stringify(state.calls)).not.toContain(RAW_CCCD);
    expect(JSON.stringify(r)).not.toContain(RAW_CCCD);
  });

  it("a new number needs the renter's consent", async () => {
    const r = await updateTenantAction({ tenantId: TENANT_ID, data: { ...renterData, idNumber: RAW_CCCD } });
    expect(r).toMatchObject({ ok: false, error: { code: "VALIDATION_ERROR" } });
    if (!r.ok) expect(r.error.fieldErrors?.["data.idConsent"]?.length).toBeGreaterThan(0);
    expect(state.calls).toEqual([]);
  });

  it("refuses a new number when the HMAC key is missing (never stores it unhashed)", async () => {
    state.hmacKey = undefined;
    const r = await updateTenantAction({ tenantId: TENANT_ID, data: { ...renterData, idNumber: RAW_CCCD, idConsent: true } });
    expect(r).toMatchObject({ ok: false, error: { code: "NOT_CONFIGURED" } });
    expect(state.calls).toEqual([]);
    // …but edits without a new number still work
    expect((await updateTenantAction({ tenantId: TENANT_ID, data: renterData })).ok).toBe(true);
  });
});

describe("renter invitation + acceptance", () => {
  it("invite: anonymous → UNAUTHENTICATED, demo → DEMO_READ_ONLY, bad email → VALIDATION_ERROR; no DB call", async () => {
    state.user = null;
    expect(await inviteTenantAccountAction({ tenantId: TENANT_ID, email: "a@b.vn" })).toMatchObject({ ok: false, error: { code: "UNAUTHENTICATED" } });
    state.user = owner;
    expect(await inviteTenantAccountAction({ tenantId: TENANT_ID, email: "khong-hop-le" })).toMatchObject({ ok: false, error: { code: "VALIDATION_ERROR" } });
    state.demo = true;
    expect(await inviteTenantAccountAction({ tenantId: TENANT_ID, email: "a@b.vn" })).toMatchObject({ ok: false, error: { code: "DEMO_READ_ONLY" } });
    expect(state.rpcCalls).toEqual([]);
  });

  it("the invite never carries an owner id — the DB function derives it from auth.uid()", async () => {
    expect((await inviteTenantAccountAction({ tenantId: TENANT_ID, email: "a@b.vn", ownerId: OTHER_OWNER })).ok).toBe(true);
    expect(state.rpcCalls).toEqual([["invite_tenant_account", { p_tenant_id: TENANT_ID, p_email: "a@b.vn" }]]);
  });

  it("accept validates the kind and id before calling the DB", async () => {
    state.user = renter;
    expect(await acceptInvitationAction({ kind: "owner", invitationId: TENANT_ID })).toMatchObject({ ok: false, error: { code: "VALIDATION_ERROR" } });
    expect(await acceptInvitationAction({ kind: "employee", invitationId: "x" })).toMatchObject({ ok: false, error: { code: "VALIDATION_ERROR" } });
    expect(state.rpcCalls).toEqual([]);
  });

  it("a role-less account (invited employee before accepting) can accept an employee invitation", async () => {
    state.user = { id: "12121212-1212-4212-8212-121212121212", email: "nv@homi.test", fullName: "NV", roles: [], ownerId: null };
    expect(await acceptInvitationAction({ kind: "employee", invitationId: TENANT_ID })).toEqual({ ok: true, data: { next: "/dashboard" } });
    expect(state.rpcCalls).toEqual([["accept_employee_invite", { p_employee_id: TENANT_ID }]]);
  });
});

describe("submitOwnerVerificationAction (Hồ sơ xác minh)", () => {
  const doc = `${OWNER_ID}/verification/9f1c.pdf`;

  it("OWNER only — managers, staff and renters are refused", async () => {
    for (const u of [manager, staff, renter]) {
      state.user = u;
      expect(await submitOwnerVerificationAction({ documentPaths: [doc] })).toMatchObject({ ok: false, error: { code: "FORBIDDEN" } });
    }
    state.user = null;
    expect(await submitOwnerVerificationAction({ documentPaths: [doc] })).toMatchObject({ ok: false, error: { code: "UNAUTHENTICATED" } });
    expect(state.calls).toEqual([]);
  });

  it("stores a pending request for the session owner with the uploaded private paths", async () => {
    const r = await submitOwnerVerificationAction({ businessName: "Hộ KD Hòa Bình", taxCode: "0312345678", documentPaths: [doc], ownerId: OTHER_OWNER });
    expect(r.ok).toBe(true);
    const [w] = writes();
    expect(w).toMatchObject({
      table: "owner_verifications",
      op: "insert",
      payload: { owner_id: OWNER_ID, status: "pending", tax_code: "0312345678", document_paths: [doc] },
    });
  });

  it("rejects a document path outside the owner's own folder (another owner's file)", async () => {
    const r = await submitOwnerVerificationAction({ documentPaths: [doc, `${OTHER_OWNER}/verification/x.pdf`] });
    expect(r).toMatchObject({ ok: false, error: { code: "VALIDATION_ERROR" } });
    expect(state.calls).toEqual([]);
  });

  it("validates (no documents, bad tax code) and stays read-only in demo", async () => {
    expect(await submitOwnerVerificationAction({ documentPaths: [] })).toMatchObject({ ok: false, error: { code: "VALIDATION_ERROR" } });
    expect(await submitOwnerVerificationAction({ taxCode: "12", documentPaths: [doc] })).toMatchObject({ ok: false, error: { code: "VALIDATION_ERROR" } });
    state.demo = true;
    expect(await submitOwnerVerificationAction({ documentPaths: [doc] })).toMatchObject({ ok: false, error: { code: "DEMO_READ_ONLY" } });
    expect(state.calls).toEqual([]);
  });
});
