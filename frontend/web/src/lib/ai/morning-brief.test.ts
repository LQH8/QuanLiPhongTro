import { describe, expect, it } from "vitest";
import { briefPrompt, numbersAreGrounded, templateBrief, type BriefFacts } from "./morning-brief";

const facts: BriefFacts = {
  date: "26/12/2026",
  overdue: { count: 2, total: "5.350.000 ₫", rooms: [{ room: "P101", amount: "3.100.000 ₫", days: 9 }, { room: "P203", amount: "2.250.000 ₫", days: 3 }] },
  toRead: 4,
  oddMeters: 1,
  expiring: { count: 1, rooms: [{ room: "P305", until: "10/01/2027" }] },
  newRepairs: 0,
  vacant: { count: 2, rooms: ["P102", "P104"] },
  residence: 0,
};
const calm: BriefFacts = { date: "26/12/2026", overdue: { count: 0, total: "0 ₫", rooms: [] }, toRead: 0, oddMeters: 0, expiring: { count: 0, rooms: [] }, newRepairs: 0, vacant: { count: 0, rooms: [] }, residence: 0 };

describe("morning brief", () => {
  it("template: most urgent first, only what needs doing, never a zero", () => {
    const lines = templateBrief(facts);
    expect(lines[0]).toContain("5.350.000 ₫");
    expect(lines[0]).toContain("P101");
    expect(lines.join("\n")).not.toMatch(/(^|\s)0 /);
    expect(lines).toHaveLength(5);
  });
  it("template: a quiet day says so", () => {
    expect(templateBrief(calm)).toEqual(["Hôm nay không có việc gấp. Chúc bạn một ngày nhẹ nhàng."]);
  });
  it("accepts text whose numbers all come from the facts", () => {
    expect(numbersAreGrounded("Ưu tiên P101 còn 3.100.000 ₫, quá hạn 9 ngày. Có 4 phòng chưa ghi điện nước.", facts)).toBe(true);
  });
  it("rejects an invented amount, count or room, and rounded money", () => {
    expect(numbersAreGrounded("Tổng nợ 6.000.000 ₫", facts)).toBe(false);
    expect(numbersAreGrounded("Phòng P999 quá hạn", facts)).toBe(false);
    expect(numbersAreGrounded("Còn nợ 5,35 triệu", facts)).toBe(false);
  });
  it("prompt carries the facts as data", () => {
    expect(briefPrompt(facts)).toContain('"P101"');
  });
});
