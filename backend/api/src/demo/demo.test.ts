import { describe, expect, it } from "vitest";
import { DemoDataSource } from "./demo-data-source";
import { DEMO_IDS } from "./dataset";

const ds = new DemoDataSource(new Date("2026-12-07T03:00:00Z"));

describe("DemoDataSource", () => {
  it("builds a consistent owner overview", async () => {
    const o = await ds.getOwnerOverview(DEMO_IDS.owner);
    expect(o.totalRooms).toBeGreaterThan(20);
    expect(o.occupiedRooms + o.vacantRooms + o.maintenanceRooms).toBeLessThanOrEqual(o.totalRooms);
    expect(o.revenueSeries).toHaveLength(6);
    expect(o.outstandingAmount).toBeGreaterThan(0);
  });
  it("lists readings of a period range, both ends included, for one owner only", async () => {
    const rows = await ds.listReadingsBetween(DEMO_IDS.owner, "2026-09-01", "2026-11-01");
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((r) => r.period >= "2026-09-01" && r.period <= "2026-11-01" && r.owner_id === DEMO_IDS.owner)).toBe(true);
    expect(new Set(rows.map((r) => r.period))).toEqual(new Set(["2026-09-01", "2026-10-01", "2026-11-01"]));
    expect(await ds.listReadingsBetween("00000000-0000-4000-8000-00000000dead", "2026-01-01", "2026-12-01")).toEqual([]);
  });
  it("scopes data by owner", async () => {
    expect(await ds.listRooms("00000000-0000-4000-8000-00000000dead")).toEqual([]);
  });
  it("invoice totals equal item sums", async () => {
    const [first] = await ds.listInvoices(DEMO_IDS.owner);
    const detail = first && (await ds.getInvoice(DEMO_IDS.owner, first.id));
    expect(detail).toBeTruthy();
    const sum = detail!.items.reduce((s, i) => s + (i.item_type === "discount" ? -Math.abs(i.amount) : i.amount), 0);
    expect(sum).toBe(detail!.total_amount);
    for (const it of detail!.items) expect(Number.isInteger(it.amount)).toBe(true);
  });
  it("gives the demo tenant a home with an open invoice", async () => {
    const home = await ds.getTenantHome(DEMO_IDS.tenantUser);
    expect(home?.room).toBeTruthy();
    expect(home?.currentInvoice?.status).toBe("issued");
  });
  it("tenant cannot read another tenant's invoice", async () => {
    const others = await ds.listInvoices(DEMO_IDS.owner);
    const mine = new Set((await ds.listTenantInvoices(DEMO_IDS.tenantUser)).map((i) => i.id));
    const foreign = others.find((i) => !mine.has(i.id));
    expect(await ds.getTenantInvoice(DEMO_IDS.tenantUser, foreign!.id)).toBeNull();
  });

  it("tenant list exposes the account state: linked, invited or none", async () => {
    const list = await ds.listTenants(DEMO_IDS.owner);
    const linked = list.filter((t) => t.user_id);
    const invited = list.filter((t) => t.pendingInvitationEmail);
    expect(linked.length).toBeGreaterThan(0);
    expect(linked.every((t) => t.pendingInvitationEmail === null)).toBe(true);
    expect(invited).toHaveLength(2);
    expect(invited.every((t) => !t.user_id && t.pendingInvitationEmail === t.pendingInvitationEmail?.toLowerCase())).toBe(true);
  });
});

