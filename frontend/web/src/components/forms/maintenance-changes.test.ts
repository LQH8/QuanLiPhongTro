import { describe, expect, it } from "vitest";
import { changedMaintenance } from "./maintenance-changes";

const current = { status: "assigned", assigneeId: "e1", assigneeName: "Tú", costAmount: 150_000, note: "Đã gọi thợ" };
const same = { requestId: "r", status: "assigned" as const, assignedEmployeeId: "e1", costAmount: 150_000, note: "Đã gọi thợ" };

describe("changedMaintenance", () => {
  it("an untouched form sends nothing but the id", () => {
    expect(changedMaintenance(same, current)).toEqual({ requestId: "r" });
  });
  it("changing the status alone never touches assignee, cost or note", () => {
    expect(changedMaintenance({ ...same, status: "resolved" }, current)).toEqual({ requestId: "r", status: "resolved" });
  });
  it("clearing a field on purpose is sent as null", () => {
    expect(changedMaintenance({ ...same, assignedEmployeeId: null, costAmount: null, note: " " }, current)).toEqual({ requestId: "r", assignedEmployeeId: null, costAmount: null, note: null });
  });
  it("a new request with no status picked stays new", () => {
    expect(changedMaintenance({ requestId: "r", status: undefined, assignedEmployeeId: null, costAmount: 50_000, note: "" }, { status: "open", assigneeId: null, assigneeName: null, costAmount: null, note: null }))
      .toEqual({ requestId: "r", costAmount: 50_000 });
  });
});
