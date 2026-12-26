// @vitest-environment node
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, expect, it, vi } from "vitest";

const source = readFileSync(new URL("../../public/sw.js", import.meta.url), "utf8");
const origin = "https://homi.example";

/** Runs the real public/sw.js with a stand-in for the browser's worker scope. */
function worker(openPages: Array<{ url: string; focus: () => void }> = []) {
  const handlers: Record<string, (e: unknown) => void> = {};
  const showNotification = vi.fn(async () => {});
  const openWindow = vi.fn(async () => {});
  runInNewContext(source, {
    URL,
    self: { location: { origin }, registration: { showNotification }, clients: { matchAll: async () => openPages, openWindow, claim: vi.fn() }, skipWaiting: vi.fn(), addEventListener: (name: string, fn: (e: unknown) => void) => void (handlers[name] = fn) },
  });
  const fire = async (name: string, event: object) => {
    let wait: Promise<unknown> = Promise.resolve();
    handlers[name]!({ ...event, waitUntil: (p: Promise<unknown>) => void (wait = p) });
    await wait;
  };
  const click = (url: unknown) => fire("notificationclick", { notification: { close: vi.fn(), data: { url } } });
  return { fire, click, showNotification, openWindow };
}

describe("service worker", () => {
  it("shows the message", async () => {
    const w = worker();
    await w.fire("push", { data: { json: () => ({ title: "Có hóa đơn mới", body: "Hạn 05/01", url: "/portal/invoices", tag: "n1" }) } });
    expect(w.showNotification).toHaveBeenCalledWith("Có hóa đơn mới", expect.objectContaining({ body: "Hạn 05/01", tag: "n1", data: { url: "/portal/invoices" } }));
  });
  it("still shows something for an empty or broken message", async () => {
    const w = worker();
    await w.fire("push", { data: null });
    await w.fire("push", { data: { json: () => JSON.parse("{") } });
    expect(w.showNotification).toHaveBeenCalledTimes(2);
    expect(w.showNotification).toHaveBeenLastCalledWith("Homi", expect.objectContaining({ body: "Bạn có thông báo mới." }));
  });
  it("a click opens the page, or focuses it when it is already open", async () => {
    const w = worker();
    await w.click("/portal/invoices");
    expect(w.openWindow).toHaveBeenCalledWith(`${origin}/portal/invoices`);
    const focus = vi.fn();
    const w2 = worker([{ url: `${origin}/portal/invoices`, focus }]);
    await w2.click("/portal/invoices");
    expect(focus).toHaveBeenCalled();
    expect(w2.openWindow).not.toHaveBeenCalled();
  });
  it.each(["https://evil.test/x", "//evil.test/x", "javascript:alert(1)"])("never opens another site: %s", async (url) => {
    const w = worker();
    await w.click(url);
    expect(w.openWindow).toHaveBeenCalledWith(`${origin}/`);
  });
});
