import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";

const { sendNotification } = vi.hoisted(() => ({ sendNotification: vi.fn() }));
vi.mock("web-push", () => ({ sendNotification }));
import { dispatchPush, pushPayload, sendToApp, sendToDevice, type PushRow } from "./push";

const OWNER = "11111111-1111-4111-8111-111111111111";
const RENTER = "22222222-2222-4222-8222-222222222222";
const INVOICE = "33333333-3333-4333-8333-333333333333";
const config = { subject: "https://homi.example", publicKey: "pub", privateKey: "priv" };
const device = (id: string) => ({ id, endpoint: `https://fcm.googleapis.com/fcm/send/${id}`, p256dh: "k", auth: "a" });
const row = (id: string, over: Partial<PushRow> = {}): PushRow => ({
  notification_id: id, owner_id: OWNER, recipient_user_id: RENTER, type: "invoice_issued", title: "Có hóa đơn mới", body: "Hạn 05/01", data: { invoiceId: INVOICE }, devices: [device(`${id}-a`)], ...over,
});
const failWith = (statusCode?: number) => Promise.reject(Object.assign(new Error("push"), { statusCode }));

function fakeAdmin(batches: PushRow[][]) {
  const rpc = vi.fn(async (name: string, args: Record<string, unknown>) => {
    void args;
    return { data: name === "claim_push_batch" ? (batches.shift() ?? []) : null, error: null };
  });
  return { rpc, admin: { rpc } as unknown as SupabaseClient, finished: () => rpc.mock.calls.filter((c) => c[0] === "finish_push_batch").map((c) => c[1]) };
}

beforeEach(() => {
  sendNotification.mockReset().mockResolvedValue({ statusCode: 201 });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("pushPayload", () => {
  it("opens the renter's page for a renter and the management page for the landlord or staff", () => {
    expect(pushPayload(row("n1"))).toEqual({ title: "Có hóa đơn mới", body: "Hạn 05/01", url: `/portal/invoices/${INVOICE}`, tag: "n1" });
    expect(pushPayload(row("n2", { recipient_user_id: OWNER, type: "maintenance_reported", data: {} })).url).toBe("/dashboard/maintenance");
    expect(pushPayload(row("n3", { type: "maintenance_assigned", data: {} })).url).toBe("/dashboard/maintenance");
    expect(pushPayload(row("n7", { type: "owner_payment_received", data: { invoiceId: INVOICE, side: "manage" } })).url).toBe(`/dashboard/invoices/${INVOICE}`);
    expect(pushPayload(row("n4", { type: "maintenance_update", data: {} })).url).toBe("/portal/maintenance");
  });
  it("verification news opens the admin's queue or the landlord's file", () => {
    expect(pushPayload(row("n9", { type: "verification_submitted", data: {} })).url).toBe("/admin/verifications");
    expect(pushPayload(row("n10", { recipient_user_id: OWNER, type: "verification_reviewed", data: {} })).url).toBe("/dashboard/settings#ho-so-xac-minh");
  });
  it("falls back to a page that exists when there is nothing to open", () => {
    expect(pushPayload(row("n5", { type: "announcement", data: null })).url).toBe("/portal/notifications");
    expect(pushPayload(row("n6", { type: "employee_updated", data: {} })).url).toBe("/dashboard/account");
    expect(pushPayload(row("n8", { type: "employee_unlocked", data: {} })).url).toBe("/dashboard");
  });
});

describe("sendToDevice", () => {
  it.each([[404, "gone"], [410, "gone"], [429, "retry"], [503, "retry"], [undefined, "retry"], [403, "rejected"], [413, "rejected"]])("status %s → %s", async (status, expected) => {
    sendNotification.mockImplementation(() => failWith(status));
    expect(await sendToDevice(config, device("d"), pushPayload(row("n")))).toBe(expected);
  });
  it("never logs the device address", async () => {
    sendNotification.mockImplementation(() => failWith(500));
    await sendToDevice(config, device("secret-device"), pushPayload(row("n")));
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain("secret-device");
  });
});

describe("mobile app (Expo)", () => {
  const app = (id: string) => ({ id, endpoint: `ExponentPushToken[${id}aaaaaaaaaa]`, p256dh: null, auth: null });
  const fetchMock = vi.fn();
  const answer = (data: unknown, status = 200) => new Response(JSON.stringify({ data }), { status });
  beforeEach(() => vi.stubGlobal("fetch", fetchMock.mockReset()));
  afterEach(() => vi.unstubAllGlobals());

  it("sends the general title and the page to open, never the text with amounts or names", async () => {
    fetchMock.mockResolvedValue(answer([{ status: "ok", id: "t1" }]));
    const n = row("n1", { type: "payment_received", title: "Đã nhận thanh toán", body: "Đã ghi nhận 3.900.000 đ", data: { invoiceId: INVOICE, paymentId: "p" } });
    expect(await sendToApp(n, [app("a")])).toEqual([{ result: "sent", ticket: "t1" }]);
    const sent = String(fetchMock.mock.calls[0]![1].body);
    expect(sent).not.toContain("3.900.000");
    expect(JSON.parse(sent)[0]).toMatchObject({ title: "Đã nhận thanh toán", data: { notificationId: "n1", screen: "invoice", id: INVOICE } });
  });
  it("maps tickets and outages", async () => {
    fetchMock.mockResolvedValueOnce(answer([{ status: "error", details: { error: "DeviceNotRegistered" } }, { status: "error", details: { error: "InvalidCredentials" } }]));
    expect((await sendToApp(row("n"), [app("a"), app("b")])).map((r) => r.result)).toEqual(["gone", "rejected"]);
    fetchMock.mockResolvedValueOnce(answer(null, 503));
    expect(await sendToApp(row("n"), [app("a")])).toEqual([{ result: "retry" }]);
    fetchMock.mockRejectedValueOnce(new Error("offline"));
    expect(await sendToApp(row("n"), [app("a")])).toEqual([{ result: "retry" }]);
  });
  it("one person with a browser and the app gets both; the ticket is kept; an uninstalled app is removed", async () => {
    const { admin, rpc, finished } = fakeAdmin([[row("n1", { devices: [device("web"), app("app")] })]]);
    const base = rpc.getMockImplementation()!;
    rpc.mockImplementation(async (name, args) => (name === "take_push_tickets" ? { data: [{ ticket_id: "old", device_id: "gone-app" }, { ticket_id: "fine", device_id: "app" }] as never, error: null } : base(name, args)));
    fetchMock.mockResolvedValueOnce(answer([{ status: "ok", id: "t1" }])).mockResolvedValueOnce(answer({ old: { status: "error", details: { error: "DeviceNotRegistered" } }, fine: { status: "ok" } }));
    expect(await dispatchPush(admin, config)).toEqual({ sent: 2, error: null });
    expect(rpc).toHaveBeenCalledWith("save_push_tickets", { p_tickets: [{ ticket: "t1", device: "app" }] });
    expect(finished()).toEqual([{ p_done: ["n1"], p_gone: [] }, { p_done: [], p_gone: ["gone-app"] }]);
  });
});

describe("dispatchPush", () => {
  it("finishes what was delivered, removes dead devices, keeps what should be tried again", async () => {
    sendNotification.mockImplementation(({ endpoint }: { endpoint: string }) =>
      endpoint.endsWith("dead") ? failWith(410) : endpoint.endsWith("busy") ? failWith(503) : Promise.resolve({ statusCode: 201 }));
    const { admin, finished } = fakeAdmin([[
      row("ok"),
      row("one-of-two", { devices: [device("busy"), device("fine")] }),
      row("dead", { devices: [device("dead")] }),
      row("busy", { devices: [device("busy")] }),
      row("none", { devices: [] }),
    ]]);
    expect(await dispatchPush(admin, config)).toEqual({ sent: 2, error: null });
    expect(finished()).toEqual([{ p_done: expect.arrayContaining(["ok", "one-of-two", "dead", "none"]), p_gone: ["dead"] }]);
    expect((finished()[0] as { p_done: string[] }).p_done).not.toContain("busy");
  });
  it("goes on with the next batch while batches are full", async () => {
    const { admin, finished } = fakeAdmin([Array.from({ length: 50 }, (_, i) => row(`a${i}`)), [row("last")]]);
    expect((await dispatchPush(admin, config)).sent).toBe(51);
    expect(finished()).toHaveLength(2);
  });
  it("reports a database error", async () => {
    const admin = { rpc: vi.fn(async () => ({ data: null, error: { code: "PGRST202" } })) } as unknown as SupabaseClient;
    expect(await dispatchPush(admin, config)).toEqual({ sent: 0, error: "PGRST202" });
  });
});
