/* Homi service worker: push notifications only. No fetch handler, nothing is cached. */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    /* not ours: show the generic text (browsers require a notification for every push) */
  }
  event.waitUntil(
    self.registration.showNotification(data.title || "Homi", {
      body: data.body || "Bạn có thông báo mới.",
      icon: "/icons/icon-192.png",
      badge: "/icons/badge-96.png",
      lang: "vi",
      tag: data.tag || undefined,
      data: { url: data.url || "/" },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  let url = new URL("/", self.location.origin);
  try {
    const wanted = new URL(event.notification.data.url, self.location.origin);
    if (wanted.origin === self.location.origin) url = wanted;
  } catch {
    /* keep the home page */
  }
  // a new window, so a form someone is filling in is never navigated away; an open page with the same address is reused
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((windows) => {
      const open = windows.find((w) => w.url === url.href);
      return open ? open.focus() : self.clients.openWindow(url.href);
    }),
  );
});
