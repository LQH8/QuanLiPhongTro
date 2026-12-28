import { describe, expect, it } from "vitest";
import { parseWorkplaces, pickWorkplace } from "./workplace";

const rows = [
  { owner_id: "a", owner_name: "Chủ A", role: "STAFF", locked: false },
  { owner_id: "b", owner_name: "Chủ B", role: "MANAGER", locked: false },
];

describe("workplaces", () => {
  it("defaults to the first employment and follows a valid choice, with that employment's own role", () => {
    const all = parseWorkplaces(rows);
    expect(pickWorkplace(all, undefined)).toMatchObject({ ownerId: "a", role: "STAFF" });
    expect(pickWorkplace(all, "b")).toMatchObject({ ownerId: "b", role: "MANAGER" });
  });

  it("ignores a landlord this person does not work for", () => {
    expect(pickWorkplace(parseWorkplaces(rows), "someone-else")?.ownerId).toBe("a");
  });

  it("skips a locked landlord while another is open; all locked stays locked", () => {
    const one = parseWorkplaces([{ ...rows[0], locked: true }, rows[1]]);
    expect(pickWorkplace(one, "a")?.ownerId).toBe("b");
    const both = parseWorkplaces(rows.map((r) => ({ ...r, locked: true })));
    expect(pickWorkplace(both, "b")?.locked).toBe(true);
  });

  it("no function yet or an unexpected role gives no choices", () => {
    expect(parseWorkplaces(null)).toEqual([]);
    expect(parseWorkplaces([{ owner_id: "a", role: "OWNER" }])).toEqual([]);
    expect(pickWorkplace([], "a")).toBeNull();
  });
});
