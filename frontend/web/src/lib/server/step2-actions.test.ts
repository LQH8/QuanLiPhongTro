import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SessionUser } from "@smarthost/types";

/** Server actions added for step 2: edit forms, renter invitations, owner verification documents. */
const state: {
  user: SessionUser | null;
  demo: boolean;
  row: { owner_id: string; document_paths: string[] } | null;
  signed: string | null;
} = { user: null, demo: false, row: null, signed: null };

const rpc = vi.fn<(fn: string, args: unknown) => Promise<{ data: string; error: null }>>(async () => ({ data: "22222222-2222-4222-8222-222222222222", error: null }));
type SignedUrlResult = { data: { signedUrl: string } | null; error: { message: string } | null };
const createSignedUrl = vi.fn<(path: string, ttl: number) => Promise<SignedUrlResult>>(async () =>
  state.signed ? { data: { signedUrl: state.signed }, error: null } : { data: null, error: { message: "boom" } },
);
const fakeClient = {
  rpc,
  from: () => {
    const q = { select: () => q, eq: () => q, maybeSingle: async () => ({ data: state.row, error: null }) };
    return q;
  },
  storage: { from: () => ({ createSignedUrl }) },
};

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ host: "homi.test", "x-forwarded-proto": "https" }) }));
vi.mock("@/lib/auth/session", () => ({ getSessionUser: async () => state.user }));
vi.mock("@/lib/env", () => ({ isDemoMode: () => state.demo, serverEnv: () => ({ ID_NUMBER_HMAC_KEY: "k".repeat(32) }) }));
vi.mock("@/lib/supabase/server", () => ({ createSupabaseServerClient: async () => fakeClient }));

const { openVerificationDocumentAction, inviteTenantAccountAction, updateTenantAction, updateRoomAction } = await import("./owner-actions");
const { acceptInvitationAction } = await import("./invitation-actions");

const OWNER_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_OWNER = "33333333-3333-4333-8333-333333333333";
const VID = "44444444-4444-4444-8444-444444444444";
const TID = "55555555-5555-4555-8555-555555555555";
const owner: SessionUser = { id: OWNER_ID, email: "o@homi.test", fullName: "Chủ", roles: ["OWNER"], ownerId: OWNER_ID };
const manager: SessionUser = { id: "66666666-6666-4666-8666-666666666666", email: null, fullName: "QL", roles: ["MANAGER"], ownerId: OWNER_ID };
const staff: SessionUser = { ...manager, roles: ["STAFF"] };
const tenant: SessionUser = { id: "77777777-7777-4777-8777-777777777777", email: null, fullName: "Thuê", roles: ["TENANT"], ownerId: null };
const admin: SessionUser = { id: "88888888-8888-4888-8888-888888888888", email: null, fullName: "QT", roles: ["SUPER_ADMIN"], ownerId: null };

beforeEach(() => {
  state.user = owner;
  state.demo = false;
  state.row = { owner_id: OWNER_ID, document_paths: [`${OWNER_ID}/verification/a.pdf`] };
  state.signed = "https://storage.test/signed?token=x";
  rpc.mockClear();
  createSignedUrl.mockClear();
});

describe("openVerificationDocumentAction", () => {
  it("gives the submitting owner a 60-second signed URL", async () => {
    const r = await openVerificationDocumentAction({ verificationId: VID, index: 0 });
    expect(r).toEqual({ ok: true, data: { url: state.signed, sample: false } });
    expect(createSignedUrl).toHaveBeenCalledWith(`${OWNER_ID}/verification/a.pdf`, 60);
  });

  it("lets a platform admin view any owner's document", async () => {
    state.user = admin;
    state.row = { owner_id: OTHER_OWNER, document_paths: [`${OTHER_OWNER}/verification/b.png`] };
    expect((await openVerificationDocumentAction({ verificationId: VID, index: 0 })).ok).toBe(true);
  });

  it("refuses tenants, managers and staff outright", async () => {
    for (const u of [tenant, manager, staff]) {
      state.user = u;
      const r = await openVerificationDocumentAction({ verificationId: VID, index: 0 });
      expect(r).toMatchObject({ ok: false, error: { code: "FORBIDDEN" } });
    }
    expect(createSignedUrl).not.toHaveBeenCalled();
  });

  it("never signs another owner's document, a missing index or a path outside the owner's folder", async () => {
    state.row = { owner_id: OTHER_OWNER, document_paths: [`${OTHER_OWNER}/verification/b.png`] };
    expect(await openVerificationDocumentAction({ verificationId: VID, index: 0 })).toMatchObject({ ok: false, error: { code: "NOT_FOUND" } });
    state.row = { owner_id: OWNER_ID, document_paths: [`${OWNER_ID}/verification/a.pdf`] };
    expect(await openVerificationDocumentAction({ verificationId: VID, index: 3 })).toMatchObject({ ok: false, error: { code: "NOT_FOUND" } });
    state.row = { owner_id: OWNER_ID, document_paths: [`${OTHER_OWNER}/verification/x.pdf`] };
    expect(await openVerificationDocumentAction({ verificationId: VID, index: 0 })).toMatchObject({ ok: false, error: { code: "NOT_FOUND" } });
    expect(createSignedUrl).not.toHaveBeenCalled();
  });

  it("returns a sample marker in demo mode without touching storage", async () => {
    state.demo = true;
    expect(await openVerificationDocumentAction({ verificationId: VID, index: 0 })).toEqual({ ok: true, data: { url: null, sample: true } });
    expect(createSignedUrl).not.toHaveBeenCalled();
  });

  it("reports a storage failure instead of a broken link", async () => {
    state.signed = null;
    expect(await openVerificationDocumentAction({ verificationId: VID, index: 0 })).toMatchObject({ ok: false, error: { code: "EXTERNAL_SERVICE_ERROR" } });
  });
});

describe("renter invitations", () => {
  it("owner invite calls the DB function with the normalised email and returns the join link", async () => {
    const r = await inviteTenantAccountAction({ tenantId: TID, email: " Ha@Example.com " });
    expect(r).toEqual({ ok: true, data: { id: "22222222-2222-4222-8222-222222222222", joinUrl: "https://homi.test/invitations" } });
    expect(rpc).toHaveBeenCalledWith("invite_tenant_account", { p_tenant_id: TID, p_email: "ha@example.com" });
  });

  it("staff (tenant.view only) cannot invite", async () => {
    state.user = staff;
    expect(await inviteTenantAccountAction({ tenantId: TID, email: "ha@example.com" })).toMatchObject({ ok: false, error: { code: "FORBIDDEN" } });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("accepting routes by kind and refuses writes in demo", async () => {
    state.user = tenant;
    expect(await acceptInvitationAction({ kind: "tenant", invitationId: VID })).toEqual({ ok: true, data: { next: "/portal" } });
    expect(rpc).toHaveBeenLastCalledWith("accept_tenant_invitation", { p_invitation_id: VID });
    expect(await acceptInvitationAction({ kind: "employee", invitationId: VID })).toEqual({ ok: true, data: { next: "/dashboard" } });
    expect(rpc).toHaveBeenLastCalledWith("accept_employee_invite", { p_employee_id: VID });
    state.demo = true;
    expect(await acceptInvitationAction({ kind: "tenant", invitationId: VID })).toMatchObject({ ok: false, error: { code: "DEMO_READ_ONLY" } });
  });

  it("anonymous visitors cannot accept", async () => {
    state.user = null;
    expect(await acceptInvitationAction({ kind: "tenant", invitationId: VID })).toMatchObject({ ok: false, error: { code: "UNAUTHENTICATED" } });
  });
});

describe("edit forms", () => {
  it("validate the wrapped data and keep demo read-only", async () => {
    const bad = await updateTenantAction({ tenantId: TID, data: { fullName: "", phone: "0912345678" } });
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.error.fieldErrors?.["data.fullName"]?.length).toBeGreaterThan(0);
    state.demo = true;
    const room = { buildingId: TID, code: "A101", baseRentAmount: 3_000_000, depositAmount: 3_000_000, maxOccupants: 2 };
    expect(await updateRoomAction({ roomId: TID, data: room })).toMatchObject({ ok: false, error: { code: "DEMO_READ_ONLY" } });
  });
});
