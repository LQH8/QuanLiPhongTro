import { describe, expect, it } from "vitest";
import { invitedEmailSchema, transferContractSchema, vnPhoneSchema } from "./index";

const A = "55555555-5555-4555-8555-555555555555";
const B = "88888888-8888-4888-8888-888888888888";

describe("phone numbers", () => {
  it("every usual way to write a number is stored the same", () => {
    for (const v of ["0912345678", "+84 912 345 678", "0084912345678", "84912345678", "0912.345.678", "(091) 234-5678"]) {
      expect(vnPhoneSchema.parse(v)).toBe("0912345678");
    }
  });
  it("refuses what is not a mobile number", () => {
    for (const v of ["", "12345", "0112345678", "+1 912 345 678"]) expect(vnPhoneSchema.safeParse(v).success).toBe(false);
  });
});

describe("room change input", () => {
  const ok = { contractId: A, newRoomId: B, movedOn: "2026-12-16", endDate: "2027-12-15", rentAmount: 3_000_000, depositAmount: 0 };
  it("meters are optional; dates, rent and one value per meter are checked", () => {
    expect(transferContractSchema.parse(ok)).toMatchObject({ finalReadings: [], startReadings: [] });
    expect(transferContractSchema.safeParse({ ...ok, endDate: "2026-12-16" }).success).toBe(false);
    expect(transferContractSchema.safeParse({ ...ok, rentAmount: 0 }).success).toBe(false);
    const twice = [{ utilityType: "water", value: 1 }, { utilityType: "water", value: 2 }];
    expect(transferContractSchema.safeParse({ ...ok, startReadings: twice }).success).toBe(false);
  });
});

it("the corrected invitation email is normalised and checked", () => {
  expect(invitedEmailSchema.parse({ employeeId: A, email: " Ten@Mail.com " }).email).toBe("ten@mail.com");
  expect(invitedEmailSchema.safeParse({ employeeId: A, email: "ten@" }).success).toBe(false);
});
