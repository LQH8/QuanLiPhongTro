import { createHash } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/observability/logger", () => ({ logger: { warn: vi.fn() } }));
import { logger } from "@/lib/observability/logger";
import { isLeakedPassword } from "./leaked-password";

const PASSWORD = "matkhau123";
const HASH = createHash("sha1").update(PASSWORD).digest("hex").toUpperCase();
const answer = (body: string, status = 200) => vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(body, { status }));
afterEach(() => vi.restoreAllMocks());

describe("leaked password check", () => {
  it("finds a leaked password and sends only 5 characters of its hash", async () => {
    const f = answer(`${"0".repeat(35)}:3\r\n${HASH.slice(5)}:120\r\n`);
    expect(await isLeakedPassword(PASSWORD)).toBe(true);
    const sent = JSON.stringify(f.mock.calls);
    expect(f.mock.calls[0]![0]).toBe(`https://api.pwnedpasswords.com/range/${HASH.slice(0, 5)}`);
    expect(sent).not.toContain(PASSWORD);
    expect(sent).not.toContain(HASH.slice(0, 8));
  });

  it("accepts a password that is not listed, or listed only as padding", async () => {
    answer(`${"A".repeat(35)}:9\r\n${HASH.slice(5)}:0`);
    expect(await isLeakedPassword(PASSWORD)).toBe(false);
  });

  it("never blocks when the service is down, and logs without the password", async () => {
    answer("", 503);
    expect(await isLeakedPassword(PASSWORD)).toBe(false);
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new DOMException("slow", "TimeoutError"));
    expect(await isLeakedPassword(PASSWORD)).toBe(false);
    expect(JSON.stringify(vi.mocked(logger.warn).mock.calls)).not.toContain(PASSWORD);
  });
});
