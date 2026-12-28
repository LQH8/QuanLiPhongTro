import { describe, expect, it } from "vitest";
import { buildingUpdateSchema, draftInvoiceEditSchema } from "./index";

const ID = "11111111-1111-4111-8111-111111111111";

describe("draftInvoiceEditSchema", () => {
  const parse = (extras: unknown[], rest = {}) => draftInvoiceEditSchema.safeParse({ invoiceId: ID, extras, ...rest });
  it("accepts extra lines and defaults to no discount", () => {
    expect(parse([{ description: " Sửa khóa ", amount: 150000 }]).data).toMatchObject({ extras: [{ description: "Sửa khóa", amount: 150000 }], discountAmount: 0, discountReason: null });
  });
  it("refuses empty, zero, negative and too many lines", () => {
    for (const x of [{ description: "", amount: 1 }, { description: "a", amount: 0 }, { description: "a", amount: -1 }, { description: "a", amount: 1.5 }]) expect(parse([x]).success).toBe(false);
    expect(parse(Array(11).fill({ description: "a", amount: 1 })).success).toBe(false);
    expect(parse([], { discountAmount: -1 }).success).toBe(false);
  });
});

describe("buildingUpdateSchema", () => {
  it("needs at least one floor and never moves the building to another complex", () => {
    const ok = buildingUpdateSchema.safeParse({ buildingId: ID, name: "Tòa A", code: "A", floorsCount: 3, propertyId: ID });
    expect(ok.data).toEqual({ buildingId: ID, name: "Tòa A", code: "A", floorsCount: 3 });
    expect(buildingUpdateSchema.safeParse({ buildingId: ID, name: "Tòa A", code: "A", floorsCount: 0 }).success).toBe(false);
  });
});
