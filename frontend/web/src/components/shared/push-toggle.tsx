"use client";

import * as React from "react";
import { BellRing, Smartphone } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { safeAction } from "@/lib/safe-action";
import { getPushSetupAction, removePushDeviceAction, savePushDeviceAction } from "@/lib/server/push-actions";
import { cn } from "@/lib/utils";

type State = "loading" | "hidden" | "iphone" | "unsupported" | "blocked" | "off" | "on";

const supported = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
/** iPhone / iPad (iPadOS says it is a Mac, but has a touch screen) opened in the browser, not from the home screen. */
const iosBrowser = () =>
  (/iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)) &&
  !window.matchMedia("(display-mode: standalone)").matches;

async function currentSubscription(): Promise<PushSubscription | null> {
  const registration = await navigator.serviceWorker.getRegistration("/");
  return (await registration?.pushManager.getSubscription()) ?? null;
}

async function subscribe(publicKey: string): Promise<PushSubscription> {
  await navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" });
  const { pushManager } = await navigator.serviceWorker.ready;
  const options = { userVisibleOnly: true, applicationServerKey: publicKey };
  try {
    return await pushManager.subscribe(options);
  } catch (error) {
    // subscribed earlier with another server key
    const old = await pushManager.getSubscription();
    if (!old) throw error;
    await old.unsubscribe();
    return pushManager.subscribe(options);
  }
}

/** Turns push notifications on or off for this phone / browser. Renders nothing where the server has no push keys (demo). */
export function PushToggle({ className }: { className?: string }) {
  const [state, setState] = React.useState<State>("loading");
  const [publicKey, setPublicKey] = React.useState<string | null>(null);
  const [pending, start] = React.useTransition();

  React.useEffect(() => {
    let alive = true;
    void (async () => {
      const subscription = supported() ? await currentSubscription().catch(() => null) : null;
      const setup = await safeAction(getPushSetupAction({ endpoint: subscription?.endpoint ?? null })).catch(() => null);
      if (!alive) return;
      if (!setup?.ok || !setup.data.publicKey) return setState("hidden");
      setPublicKey(setup.data.publicKey);
      if (!supported()) return setState(iosBrowser() ? "iphone" : "unsupported");
      if (Notification.permission === "denied") return setState("blocked");
      setState(setup.data.registered && Notification.permission === "granted" ? "on" : "off");
    })();
    return () => {
      alive = false;
    };
  }, []);

  const turnOn = () =>
    start(async () => {
      // first, directly from the tap: Safari ignores the request otherwise
      const permission = await Notification.requestPermission();
      if (permission === "denied") return setState("blocked");
      if (permission !== "granted" || !publicKey) return;
      try {
        const { endpoint, keys } = (await subscribe(publicKey)).toJSON();
        const result = await safeAction(savePushDeviceAction({ endpoint, p256dh: keys?.p256dh, auth: keys?.auth }));
        if (!result.ok) return void toast.error(result.error.message);
        setState("on");
        toast.success("Đã bật thông báo trên thiết bị này");
      } catch {
        toast.error("Chưa bật được thông báo. Kiểm tra kết nối mạng rồi thử lại.");
      }
    });

  const turnOff = () =>
    start(async () => {
      try {
        const subscription = await currentSubscription();
        if (subscription) {
          const result = await safeAction(removePushDeviceAction({ endpoint: subscription.endpoint }));
          if (!result.ok) return void toast.error(result.error.message);
          await subscription.unsubscribe();
        }
        setState("off");
        toast.success("Đã tắt thông báo trên thiết bị này");
      } catch {
        toast.error("Chưa tắt được thông báo. Vui lòng thử lại.");
      }
    });

  if (state === "loading" || state === "hidden") return null;
  const text = {
    on: "Thông báo mới sẽ hiện trên thiết bị này, kể cả khi không mở Homi.",
    off: "Nhận thông báo ngay trên thiết bị này, kể cả khi không mở Homi.",
    blocked: "Trình duyệt đang chặn thông báo của Homi. Mở phần cài đặt của trang trong trình duyệt, cho phép Thông báo rồi tải lại trang.",
    iphone: "Trên iPhone: bấm nút Chia sẻ, chọn Thêm vào MH chính, rồi mở Homi từ biểu tượng mới để bật thông báo.",
    unsupported: "Trình duyệt này không nhận được thông báo. Hãy mở Homi bằng Chrome, Edge hoặc Firefox.",
  }[state];
  const Icon = state === "iphone" ? Smartphone : BellRing;
  return (
    <div className={cn("flex items-center gap-3 px-5 py-3.5", className)}>
      <Icon className={cn("size-5 shrink-0", state === "on" ? "text-success-strong" : "text-muted-foreground-subtle")} aria-hidden />
      <p className="min-w-0 flex-1 text-sm text-foreground">{text}</p>
      {state === "off" ? (
        <Button type="button" size="sm" onClick={turnOn} disabled={pending}>
          {pending ? "Đang bật…" : "Bật"}
        </Button>
      ) : state === "on" ? (
        <Button type="button" size="sm" variant="outline" onClick={turnOff} disabled={pending}>
          {pending ? "Đang tắt…" : "Tắt"}
        </Button>
      ) : null}
    </div>
  );
}
