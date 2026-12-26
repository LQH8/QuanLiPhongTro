import { describe, expect, it } from "vitest";
import { FakeDb } from "../testing/fake-supabase";
import { saveFireSafetyChecklist } from "./fire-safety";

const P = "11111111-1111-4111-8111-111111111111";

describe("saveFireSafetyChecklist", () => {
  it("stores only known items plus the check date, scoped to the owner", async () => {
    const db = new FakeDb();
    db.tables.properties = [{ id: P, owner_id: "owner-a", fire_safety_checklist: {} }];
    const r = await saveFireSafetyChecklist(db.client(), "owner-a", { propertyId: P, items: { extinguisher: true, alarm: false }, checkedOn: "2026-12-20" });
    expect(r.ok).toBe(true);
    expect(db.rows("properties")[0]!.fire_safety_checklist).toEqual({ extinguisher: true, alarm: false, checkedOn: "2026-12-20" });
  });

  it("another owner's property is not found", async () => {
    const db = new FakeDb();
    db.tables.properties = [{ id: P, owner_id: "owner-b", fire_safety_checklist: {} }];
    const r = await saveFireSafetyChecklist(db.client(), "owner-a", { propertyId: P, items: { extinguisher: true } });
    expect(r).toMatchObject({ ok: false, error: { code: "NOT_FOUND" } });
    expect(db.rows("properties")[0]!.fire_safety_checklist).toEqual({});
  });

  it("rejects unknown items and future check dates", async () => {
    const db = new FakeDb();
    expect(await saveFireSafetyChecklist(db.client(), "owner-a", { propertyId: P, items: { sprinkler_x: true } as never })).toMatchObject({ ok: false, error: { code: "VALIDATION_ERROR" } });
    expect(await saveFireSafetyChecklist(db.client(), "owner-a", { propertyId: P, items: {}, checkedOn: "2999-01-01" })).toMatchObject({ ok: false, error: { code: "VALIDATION_ERROR" } });
  });
});

import { FIRE_SAFETY_ITEMS } from "@smarthost/shared";
import { FIRE_SAFETY_ITEM_KEYS } from "@smarthost/schemas";
describe("PCCC keys", () => {
  it("schema keys match the shared checklist", () => {
    expect([...FIRE_SAFETY_ITEM_KEYS]).toEqual(FIRE_SAFETY_ITEMS.map((i) => i.key));
  });
});
