import { describe, expect, it } from "vitest";
import { FakeDb } from "../testing/fake-supabase";
import { getPublicListing, requestViewing, savePropertyListing, saveRoomPhotos, updateViewingStatus } from "./vacancy";

const P = "11111111-1111-4111-8111-111111111111";
const R = "22222222-2222-4222-8222-222222222222";
const SLUG = "0123456789abcdef";
const soon = () => new Date(Date.now() + 86_400_000 + 7 * 3_600_000).toISOString().slice(0, 16);
const visit = (over = {}) => ({ slug: SLUG, roomId: R, name: "Khách", phone: "+84912000111", preferredAt: soon(), consent: true, ...over });

describe("vacancy link", () => {
  it("publishes through the function and returns the slug", async () => {
    const db = new FakeDb();
    db.rpcHandlers.save_property_listing = () => ({ data: SLUG });
    expect(await savePropertyListing(db.client(), { propertyId: P, active: true, phone: "0912345678", intro: "" })).toEqual({ ok: true, data: { slug: SLUG } });
    expect(db.rpcCalls[0]!.args).toEqual({ p_property_id: P, p_active: true, p_phone: "0912345678", p_intro: null });
  });

  it("sends the wished time as Vietnam time", async () => {
    const db = new FakeDb();
    db.rpcHandlers.request_viewing = () => ({ data: null });
    const at = soon();
    expect((await requestViewing(db.client(), visit({ preferredAt: at }))).ok).toBe(true);
    expect(db.rpcCalls[0]!.args).toMatchObject({ p_slug: SLUG, p_room_id: R, p_preferred_at: `${at}:00+07:00`, p_consent: true });
  });

  it("no consent, a past time or a bad phone never reaches the database", async () => {
    const db = new FakeDb();
    for (const over of [{ consent: false }, { preferredAt: "2020-01-01T08:00" }, { phone: "123" }, { slug: "x" }]) {
      expect(await requestViewing(db.client(), visit(over))).toMatchObject({ ok: false, error: { code: "VALIDATION_ERROR" } });
    }
    expect(db.rpcCalls).toEqual([]);
  });

  it("maps the database limits to messages a visitor understands", async () => {
    const db = new FakeDb();
    db.rpcHandlers.request_viewing = () => ({ error: { code: "P0001", message: "VIEWING_LIMIT" } });
    expect(await requestViewing(db.client(), visit())).toMatchObject({ ok: false, error: { code: "RATE_LIMITED" } });
    db.rpcHandlers.request_viewing = () => ({ error: { code: "P0001", message: "ROOM_NOT_VACANT" } });
    expect(await requestViewing(db.client(), visit())).toMatchObject({ ok: false, error: { code: "CONFLICT" } });
  });

  it("a malformed slug is not looked up; an unknown one is null", async () => {
    const db = new FakeDb();
    db.rpcHandlers.get_public_listing = () => ({ data: null });
    expect(await getPublicListing(db.client(), "../x")).toEqual({ ok: true, data: null });
    expect(db.rpcCalls).toEqual([]);
    expect(await getPublicListing(db.client(), SLUG)).toEqual({ ok: true, data: null });
  });

  it("status changes only on the owner's own request", async () => {
    const db = new FakeDb();
    db.tables.viewing_requests = [{ id: R, owner_id: "owner-b", status: "new" }];
    expect(await updateViewingStatus(db.client(), "owner-a", { id: R, status: "confirmed" })).toMatchObject({ ok: false, error: { code: "NOT_FOUND" } });
    expect((await updateViewingStatus(db.client(), "owner-b", { id: R, status: "confirmed" })).ok).toBe(true);
    expect(db.rows("viewing_requests")[0]!.status).toBe("confirmed");
  });
});

describe("room photos", () => {
  const O = "33333333-3333-4333-8333-333333333333";
  const photo = (n: number, owner = O, room = R) => `${owner}/${room}/44444444-4444-4444-8444-44444444444${n}.jpg`;

  it("refuses another landlord's or another room's file, a repeated photo and a seventh one", async () => {
    const db = new FakeDb();
    const bad = [[photo(1, P)], [photo(1, O, P)], [`${O}/${R}/../x.jpg`], [photo(1), photo(1)], [1, 2, 3, 4, 5, 6, 7].map((n) => photo(n))];
    for (const paths of bad) expect(await saveRoomPhotos(db.client(), O, { roomId: R, paths })).toMatchObject({ ok: false, error: { code: "VALIDATION_ERROR" } });
  });
});
