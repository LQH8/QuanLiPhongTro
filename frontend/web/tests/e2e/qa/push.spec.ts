import { expect, test } from "@playwright/test";

/** Demo server: no push keys, so the button is hidden; the service worker and manifest are the real files. */
test("manifest and service worker are served to everyone, without a login redirect", async ({ request }) => {
  const manifest = await request.get("/manifest.webmanifest", { maxRedirects: 0 });
  expect(manifest.status()).toBe(200);
  const body = await manifest.json();
  expect(body.display).toBe("standalone");
  for (const icon of body.icons) expect((await request.get(icon.src)).headers()["content-type"]).toBe("image/png");
  const sw = await request.get("/sw.js", { maxRedirects: 0 });
  expect(sw.status()).toBe(200);
  expect(sw.headers()["content-type"]).toContain("javascript");
});

test("the dispatch route refuses calls when it is not configured", async ({ request }) => {
  expect((await request.post("/api/push/dispatch")).status()).toBe(503);
});
