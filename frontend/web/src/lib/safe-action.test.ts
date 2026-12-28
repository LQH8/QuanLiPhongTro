import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { safeAction } from "./safe-action";

afterEach(() => vi.unstubAllGlobals());

describe("safeAction", () => {
  it("passes the server's answer through", async () => {
    expect(await safeAction(Promise.resolve({ ok: true as const, data: 1 }))).toEqual({ ok: true, data: 1 });
  });

  it("a dropped connection becomes an ordinary error, so the form stays open with what was typed", async () => {
    const r = await safeAction<number>(Promise.reject(new TypeError("Failed to fetch")));
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.error.code).toBe("EXTERNAL_SERVICE_ERROR");
      expect(r.error.message).toContain("Mất kết nối");
      // the request may have arrived: never claim that nothing was saved
      expect(r.error.message).toContain("kiểm tra");
    }
  });

  it("any other failure keeps the page too", async () => {
    const r = await safeAction<number>(Promise.reject(new Error("An unexpected response was received from the server.")));
    expect(r.ok ? "" : r.error.message).toContain("Tải lại trang");
  });

  it("lets Next.js redirects through", async () => {
    const redirect = Object.assign(new Error("NEXT_REDIRECT"), { digest: "NEXT_REDIRECT;push;/login;307;" });
    await expect(safeAction(Promise.reject(redirect))).rejects.toBe(redirect);
  });
});

it("every save call made from the browser is wrapped", () => {
  const src = path.resolve(import.meta.dirname, "..");
  const formOnly = new Set(["signOutAction", "switchWorkplaceAction", "enterDemoAction"]); // these redirect, nothing typed to lose
  const missing: string[] = [];
  for (const file of fs.readdirSync(src, { recursive: true, encoding: "utf8" })) {
    if (!file.endsWith(".tsx")) continue;
    const code = fs.readFileSync(path.join(src, file), "utf8");
    if (!/^\s*"use client"/.test(code)) continue;
    const names = [...code.matchAll(/import \{([^}]*)\} from "@\/lib\/server\/[\w-]*actions"/g)]
      .flatMap((m) => m[1]!.split(","))
      .map((n) => n.trim())
      .filter((n) => n.endsWith("Action") && !formOnly.has(n));
    for (const name of names) if (new RegExp(`(?<!safeAction\\()\\b${name}\\(`).test(code)) missing.push(`${file}: ${name}`);
  }
  expect(missing).toEqual([]);
});
