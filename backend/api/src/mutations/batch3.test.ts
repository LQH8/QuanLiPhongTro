import { describe, expect, it } from "vitest";
import { FakeDb } from "../testing/fake-supabase";
import { createTenant, invitationPreview, updateInvitedEmail } from "./index";
import { landlordContacts } from "./handover";
import { createSupabaseDataSource } from "../supabase/supabase-data-source";

const opts = { hashIdNumber: async () => "h" };
const E = "55555555-5555-4555-8555-555555555555";

describe("same phone for two renters", () => {
  const db = () => {
    const d = new FakeDb();
    d.rows("tenants").push({ id: "t1", owner_id: "owner-a", full_name: "Nguyễn An", phone: "+84912345678" }, { id: "t2", owner_id: "owner-b", full_name: "Người khác", phone: "0987654321" });
    return d;
  };
  it("asks first, also for a number saved the old way, and names the renter", async () => {
    const d = db();
    const r = await createTenant(d.client(), "owner-a", { fullName: "Trần Bình", phone: "0912 345 678" }, opts);
    expect(!r.ok && r.error.code).toBe("CONFLICT");
    expect(!r.ok && r.error.message).toContain("Nguyễn An");
    expect(d.rows("tenants")).toHaveLength(2);
  });
  it("saves after the landlord confirms; another landlord's renter is never mentioned", async () => {
    const d = db();
    expect((await createTenant(d.client(), "owner-a", { fullName: "Trần Bình", phone: "0912345678", allowSamePhone: true }, opts)).ok).toBe(true);
    expect((await createTenant(d.client(), "owner-a", { fullName: "Lê Cường", phone: "0987654321" }, opts)).ok).toBe(true);
  });
});

describe("employee invitation", () => {
  it("a used or unknown link shows nothing", async () => {
    const d = new FakeDb();
    d.rpcHandlers.invitation_preview = () => ({ data: [] });
    expect(await invitationPreview(d.client(), E)).toEqual({ ok: true, data: null });
    d.rpcHandlers.invitation_preview = () => ({ data: [{ owner_name: "Chủ", role: "STAFF", full_name: "An", email: "an@x.vn", property_names: null }] });
    expect(await invitationPreview(d.client(), E)).toEqual({ ok: true, data: { ownerName: "Chủ", role: "STAFF", fullName: "An", email: "an@x.vn", propertyNames: [] } });
  });
  it("a bad email never reaches the database", async () => {
    const d = new FakeDb();
    const r = await updateInvitedEmail(d.client(), { employeeId: E, email: "an@" });
    expect(!r.ok && r.error.code).toBe("VALIDATION_ERROR");
    expect(d.rpcCalls).toHaveLength(0);
  });
});

it("landlord contacts come from the caller's own contracts", async () => {
  const d = new FakeDb();
  d.rpcHandlers.my_landlord_contacts = () => ({ data: [{ contract_id: "c1", owner_name: "Chủ", phone: null }] });
  const r = await landlordContacts(d.client());
  expect(r).toEqual({ ok: true, data: [{ contractId: "c1", ownerName: "Chủ", phone: null }] });
});

it("a meter with no reading yet starts from the value on the move-in report", async () => {
  const d = new FakeDb();
  d.rows("meter_handovers").push({
    id: "h", owner_id: "owner-a", contract_id: "c", room_id: "room", utility_type: "electricity", kind: "move_in", reading_value: 130,
    read_on: "2026-12-20", recorded_by: null, created_at: "2026-12-20T00:00:00Z",
  });
  const out = await createSupabaseDataSource(d.client()).listLatestReadingsBefore("owner-a", "2026-12-01");
  expect(out).toMatchObject([{ room_id: "room", utility_type: "electricity", current_value: 130 }]);
});
