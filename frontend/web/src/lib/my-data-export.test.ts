import { describe, expect, it } from "vitest";
import { MY_TENANT_COLUMNS, shapeMyDataExport } from "./my-data-export";

describe("my-data export", () => {
  it("never selects or ships the CCCD hash", () => {
    expect(MY_TENANT_COLUMNS).not.toContain("id_number_hash");
    const out = shapeMyDataExport({
      exportedAt: "2026-12-25T00:00:00Z",
      tenants: [{ id: "t1", full_name: "A", id_number_hash: "deadbeef", id_number_last4: "1234" }],
      contracts: [],
      invoices: [],
      payments: [],
      consents: [],
    });
    expect(JSON.stringify(out)).not.toContain("deadbeef");
    expect(out.profiles[0]).toEqual({ id: "t1", full_name: "A", id_number_last4: "1234" });
    expect(out.format).toBe("homi-my-data-v1");
  });
});
