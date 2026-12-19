import { afterEach, describe, expect, it, vi } from "vitest";
import { DEMO_IDS, DemoDataSource } from "@smarthost/api-client";
import { OWNER_TOOLS, TENANT_TOOLS, geminiFunctionDeclarations, toolDefinitions, type AiTool } from "./tools";

const ds = new DemoDataSource(new Date("2026-12-10T03:00:00Z"));
const owner = { ds, ownerId: DEMO_IDS.owner };
const tenant = { ds, userId: DEMO_IDS.tenantUser };
const find = (list: readonly AiTool[], name: string) => list.find((t) => t.name === name)!;
const run = async (list: readonly AiTool[], name: string, ctx: object, args: unknown = {}) => {
  const t = find(list, name);
  return t.run(ctx as never, t.input.parse(args));
};
const PII = /\b0\d{9}\b|id_number|phone|bank_account|account_number/i;

describe("AI tools", () => {
  it("generate valid Claude tool definitions from zod", () => {
    const defs = toolDefinitions([...OWNER_TOOLS, ...TENANT_TOOLS] as readonly AiTool[]);
    for (const d of defs) {
      expect(d.input_schema.type).toBe("object");
      expect(d.input_schema).not.toHaveProperty("$schema");
      expect(d.description!.length).toBeGreaterThan(20);
    }
  });

  it("generate Gemini function declarations from the same zod schemas", () => {
    const all = [...OWNER_TOOLS, ...TENANT_TOOLS] as readonly AiTool[];
    const decls = geminiFunctionDeclarations(all);
    expect(decls.map((d) => d.name)).toEqual(all.map((t) => t.name));
    for (const d of decls) {
      expect(d.parametersJsonSchema).toMatchObject({ type: "object" });
      expect(d.parametersJsonSchema).not.toHaveProperty("$schema");
      expect(d.description!.length).toBeGreaterThan(20);
    }
  });

  it("owner tools read only the session owner's data and omit phone numbers", async () => {
    const overview = (await run(OWNER_TOOLS, "get_overview", owner)) as { totalRooms: number };
    expect(overview.totalRooms).toBeGreaterThan(0);
    const unpaid = (await run(OWNER_TOOLS, "list_invoices", owner, { state: "unpaid" })) as {
      invoices: Array<{ outstandingVND: number }>;
    };
    expect(unpaid.invoices.every((i) => i.outstandingVND > 0)).toBe(true);
    const contracts = await run(OWNER_TOOLS, "list_contracts", owner, { ending_within_days: 60 });
    expect(JSON.stringify(contracts)).not.toMatch(PII);
  });

  describe("invoice status as the screens show it", () => {
    afterEach(() => vi.useRealTimers());
    it("an unpaid invoice past its due date reads 'Quá hạn' with days, never 'Chờ thanh toán'", async () => {
      vi.useFakeTimers({ now: new Date("2027-03-01T03:00:00Z"), toFake: ["Date"] });
      const unpaid = (await run(OWNER_TOOLS, "list_invoices", owner, { state: "unpaid" })) as { total: number; invoices: Array<{ status: string }> };
      expect(unpaid.invoices.length).toBeGreaterThan(0);
      for (const i of unpaid.invoices) expect(i.status).toMatch(/^Quá hạn \(\d+ ngày\)$/);
      const overdue = (await run(OWNER_TOOLS, "list_invoices", owner, { state: "overdue" })) as { total: number };
      expect(overdue.total).toBe(unpaid.total);
      const mine = await run(TENANT_TOOLS, "list_my_invoices", tenant);
      expect(JSON.stringify(mine)).not.toContain("Chờ thanh toán");
    });
  });

  it("owner tools refuse to run without a session owner", async () => {
    await expect(run(OWNER_TOOLS, "get_overview", { ds })).rejects.toThrow("NO_OWNER_CONTEXT");
  });

  it("validate arguments strictly (unknown keys, bad period, out-of-range months)", () => {
    expect(find(OWNER_TOOLS, "list_invoices").input.safeParse({ owner_id: "x" }).success).toBe(false);
    expect(find(OWNER_TOOLS, "list_invoices").input.safeParse({ period: "12/2026" }).success).toBe(false);
    expect(find(OWNER_TOOLS, "list_invoices").input.parse({ period: "2026-12" })).toEqual({ period: "2026-12-01" });
    expect(find(OWNER_TOOLS, "get_revenue").input.safeParse({ months: 99 }).success).toBe(false);
  });

  it("tenant tools return the renter's own room and invoice breakdown", async () => {
    const home = (await run(TENANT_TOOLS, "get_my_home", tenant)) as { found: boolean; room: { code: string } | null };
    expect(home.found).toBe(true);
    expect(home.room?.code).toBeTruthy();
    const detail = (await run(TENANT_TOOLS, "explain_my_invoice", tenant)) as { found: boolean; items?: unknown[]; totalVND?: number };
    if (detail.found) expect(detail.items!.length).toBeGreaterThan(0);
    expect(JSON.stringify(detail)).not.toMatch(PII);
  });

  it("get_my_home reports consumption with the shared rule (a replaced meter counts from zero)", async () => {
    const home = (await ds.getTenantHome(DEMO_IDS.tenantUser))!;
    const base = home.latestReadings.electricity!;
    const stub = {
      getTenantHome: async () => ({
        ...home,
        latestReadings: {
          electricity: { ...base, previous_value: 1250, current_value: 40, meter_reset: true },
          water: { ...base, utility_type: "water" as const, previous_value: 100, current_value: 112.5, meter_reset: false },
        },
      }),
    };
    const out = (await run(TENANT_TOOLS, "get_my_home", { ds: stub, userId: DEMO_IDS.tenantUser })) as {
      electricity: { used: number } | null;
      water: { used: number } | null;
    };
    expect(out.electricity?.used).toBe(40);
    expect(out.water?.used).toBe(12.5);
  });

  it("tenant tools have no owner-wide tools", () => {
    const names = TENANT_TOOLS.map((t) => t.name);
    expect(names).not.toContain("list_invoices");
    expect(names).not.toContain("get_overview");
  });
});
