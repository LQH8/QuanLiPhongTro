import { describe, expect, it } from "vitest";
import { FIRE_SAFETY_ITEMS, fireSafetyProgress } from "./legal";

describe("PCCC checklist", () => {
  it("counts only known items that are ticked", () => {
    expect(FIRE_SAFETY_ITEMS.length).toBe(6);
    const p = fireSafetyProgress({ extinguisher: true, escape_route: true, unknown_key: true, alarm: false }, "2026-12-25");
    expect(p).toMatchObject({ done: 2, total: 6, checkedOn: null, stale: true });
  });

  it("a check older than a year is stale", () => {
    expect(fireSafetyProgress({ checkedOn: "2026-01-10" }, "2026-12-25").stale).toBe(false);
    expect(fireSafetyProgress({ checkedOn: "2025-12-20" }, "2026-12-25").stale).toBe(true);
  });
});
