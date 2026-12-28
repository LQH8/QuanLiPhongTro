import { describe, expect, it } from "vitest";
import { siteOrigin } from "./origin";

describe("siteOrigin", () => {
  const h = (entries: Record<string, string>) => new Headers(entries);
  it("a configured SITE_URL wins over whatever host the request came in on (stickers stay on walls for years)", () => {
    expect(siteOrigin("https://homi.example/", h({ host: "192.168.1.5:3000" }))).toBe("https://homi.example");
  });
  it("without one it falls back to the request host", () => {
    expect(siteOrigin(undefined, h({ host: "localhost:3000" }))).toBe("http://localhost:3000");
    expect(siteOrigin(undefined, h({ "x-forwarded-host": "app.homi.vn", "x-forwarded-proto": "https", host: "internal" }))).toBe("https://app.homi.vn");
  });
});
