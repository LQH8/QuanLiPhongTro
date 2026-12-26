import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";

const { sendNotification } = vi.hoisted(() => ({ sendNotification: vi.fn() }));
vi.mock("web-push", () => ({ sendNotification }));
import { dispatchPush, pushPayload, sendToDevice, type PushRow } from "./push";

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
  return { admin: { rpc } as unknown as SupabaseClient, finished: () => rpc.mock.calls.filter((c) => c[0] === "finish_push_batch").map((c) => c[1]) };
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
    expect(pushPayload(row("n4", { type: "maintenance_update", data: {} })).url).toBe("/portal/maintenance");
  });
  it("falls back to a page that exists when there is nothing to open", () => {
    expect(pushPayload(row("n5", { type: "announcement", data: null })).url).toBe("/portal/notifications");
    expect(pushPayload(row("n6", { type: "employee_updated", data: {} })).url).toBe("/dashboard");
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
