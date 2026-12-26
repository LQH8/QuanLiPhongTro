import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const actions = vi.hoisted(() => ({ getPushSetupAction: vi.fn(), savePushDeviceAction: vi.fn(), removePushDeviceAction: vi.fn() }));
vi.mock("@/lib/server/push-actions", () => actions);
import { PushToggle } from "./push-toggle";

const endpoint = "https://fcm.googleapis.com/fcm/send/x";
const setup = (publicKey: string | null, registered = false) => actions.getPushSetupAction.mockResolvedValue({ ok: true, data: { publicKey, registered } });

function browser({ permission = "default", answer = "granted", subscribed = false }: { permission?: string; answer?: string; subscribed?: boolean } = {}) {
  const subscription = { endpoint, toJSON: () => ({ endpoint, keys: { p256dh: "k", auth: "a" } }), unsubscribe: vi.fn(async () => true) };
  let current = subscribed ? subscription : null;
  const pushManager = { getSubscription: vi.fn(async () => current), subscribe: vi.fn(async () => (current = subscription)) };
  const registration = { pushManager };
  vi.stubGlobal("PushManager", class {});
  vi.stubGlobal("Notification", { permission, requestPermission: vi.fn(async () => answer) });
  Object.defineProperty(navigator, "serviceWorker", { configurable: true, value: { getRegistration: async () => (subscribed ? registration : undefined), register: vi.fn(async () => registration), ready: Promise.resolve(registration) } });
  return { subscription, pushManager };
}

beforeEach(() => {
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  Object.values(actions).forEach((a) => a.mockReset());
  actions.savePushDeviceAction.mockResolvedValue({ ok: true, data: { id: "1" } });
  actions.removePushDeviceAction.mockResolvedValue({ ok: true, data: null });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  Reflect.deleteProperty(navigator, "serviceWorker");
});

describe("PushToggle", () => {
  it("shows nothing when the server has no push keys", async () => {
    browser();
    setup(null);
    const { container } = render(<PushToggle />);
    await waitFor(() => expect(actions.getPushSetupAction).toHaveBeenCalledWith({ endpoint: null }));
    expect(container).toBeEmptyDOMElement();
  });
  it("turns on: asks permission, subscribes with the server key, saves the device", async () => {
    const { pushManager } = browser();
    setup("KEY");
    render(<PushToggle />);
    fireEvent.click(await screen.findByRole("button", { name: "Bật" }));
    expect(await screen.findByRole("button", { name: "Tắt" })).toBeInTheDocument();
    expect(pushManager.subscribe).toHaveBeenCalledWith({ userVisibleOnly: true, applicationServerKey: "KEY" });
    expect(actions.savePushDeviceAction).toHaveBeenCalledWith({ endpoint, p256dh: "k", auth: "a" });
  });
  it("explains how to allow notifications again after a refusal", async () => {
    browser({ answer: "denied" });
    setup("KEY");
    render(<PushToggle />);
    fireEvent.click(await screen.findByRole("button", { name: "Bật" }));
    expect(await screen.findByText(/đang chặn thông báo/)).toBeInTheDocument();
    expect(actions.savePushDeviceAction).not.toHaveBeenCalled();
  });
  it("is off for someone else signing in on the same browser", async () => {
    browser({ permission: "granted", subscribed: true });
    setup("KEY", false);
    render(<PushToggle />);
    expect(await screen.findByRole("button", { name: "Bật" })).toBeInTheDocument();
    expect(actions.getPushSetupAction).toHaveBeenCalledWith({ endpoint });
  });
  it("turns off: removes the device on the server, then in the browser", async () => {
    const { subscription } = browser({ permission: "granted", subscribed: true });
    setup("KEY", true);
    render(<PushToggle />);
    fireEvent.click(await screen.findByRole("button", { name: "Tắt" }));
    expect(await screen.findByRole("button", { name: "Bật" })).toBeInTheDocument();
    expect(actions.removePushDeviceAction).toHaveBeenCalledWith({ endpoint });
    expect(subscription.unsubscribe).toHaveBeenCalled();
  });
  it("tells iPhone users to add Homi to the home screen", async () => {
    setup("KEY");
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)");
    render(<PushToggle />);
    expect(await screen.findByText(/Thêm vào MH chính/)).toBeInTheDocument();
  });
});
