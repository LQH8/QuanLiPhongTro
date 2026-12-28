import { describe, expect, it } from "vitest";
import type { RoomListItem } from "@smarthost/types";
import { paymentStateOf, roomLabel, toRooms3D, utilityByRoom, type PaymentInvoice } from "./model";

// 2026-12-20 10:00 in Vietnam → period 2026-12-01
const NOW = new Date("2026-12-20T03:00:00Z");

function inv(over: Partial<PaymentInvoice>): PaymentInvoice {
  return {
    id: "i1",
    room_id: "r1",
    invoice_no: "HD-2026-12-001",
    period: "2026-12-01",
    status: "issued",
    due_date: "2026-12-25",
    total_amount: 3_000_000,
    paid_amount: 0,
    ...over,
  };
}
const rented = { activeContractId: "c1" };
const empty = { activeContractId: null };

describe("paymentStateOf", () => {
  it("unpaid and past due → Quá hạn (even while the stored status still says issued)", () => {
    expect(paymentStateOf(rented, [inv({ due_date: "2026-12-10" })], NOW)).toBe("overdue");
  });
  it("unpaid, not yet due → Chờ thanh toán; partly paid too", () => {
    expect(paymentStateOf(rented, [inv({})], NOW)).toBe("pending");
    expect(paymentStateOf(rented, [inv({ status: "partially_paid", paid_amount: 1_000_000 })], NOW)).toBe("pending");
  });
  it("an older overdue debt wins over a settled current month", () => {
    const old = inv({ id: "i0", period: "2026-11-01", due_date: "2026-11-10" });
    const cur = inv({ status: "paid", paid_amount: 3_000_000 });
    expect(paymentStateOf(rented, [old, cur], NOW)).toBe("overdue");
  });
  it("this month settled → Đã thanh toán; a 0 đ invoice is settled", () => {
    expect(paymentStateOf(rented, [inv({ status: "paid", paid_amount: 3_000_000 })], NOW)).toBe("paid");
    expect(paymentStateOf(rented, [inv({ total_amount: 0, due_date: "2026-12-01" })], NOW)).toBe("paid");
  });
  it("draft and void invoices never count", () => {
    expect(paymentStateOf(rented, [inv({ status: "draft" }), inv({ id: "v", status: "void", due_date: "2026-12-01" })], NOW)).toBe("unbilled");
  });
  it("tenant without this month's invoice → Chưa lập hóa đơn; no tenant → none", () => {
    expect(paymentStateOf(rented, [inv({ period: "2026-11-01", status: "paid", paid_amount: 3_000_000 })], NOW)).toBe("unbilled");
    expect(paymentStateOf(empty, [], NOW)).toBe("none");
  });
});

describe("toRooms3D", () => {
  const room = {
    id: "r1",
    code: "101",
    building_id: "b1",
    floor_id: "f1",
    status: "occupied",
    currentTenantName: "Trần Thu Hà",
    occupantCount: 2,
    max_occupants: 3,
    area_m2: 22,
    base_rent_amount: 3_200_000,
    deposit_amount: 3_200_000,
    outstandingAmount: 3_000_000,
    contractEndDate: "2027-06-30",
    activeContractId: "c1",
  } as unknown as RoomListItem;

  it("carries the room kind (with the Còn nợ overlay), the payment state and the shown invoice", () => {
    const [r] = toRooms3D([room], [inv({ due_date: "2026-12-10" }), inv({ id: "x", room_id: "other" })], NOW);
    expect(r!.kind).toBe("debt");
    expect(r!.payment).toBe("overdue");
    expect(r!.invoice).toMatchObject({ id: "i1", total: 3_000_000, paid: 0, label: "Quá hạn", tone: "danger" });
  });
  it("shows the latest unpaid invoice when this month has none", () => {
    const [r] = toRooms3D([room], [inv({ id: "old", period: "2026-10-01", due_date: "2026-10-10" }), inv({ id: "nov", period: "2026-11-01", due_date: "2026-11-10" })], NOW);
    expect(r!.invoice!.id).toBe("nov");
  });
});

describe("roomLabel", () => {
  it("prefixes bare numbers with P.", () => {
    expect(roomLabel("101")).toBe("P.101");
    expect(roomLabel(" A201 ")).toBe("A201");
  });
});

describe("utilityByRoom (Điện nước lens)", () => {
  const R = (room: string, period: string, prev: number, cur: number, type: "electricity" | "water" = "electricity") => ({
    room_id: room, utility_type: type, period, previous_value: prev, current_value: cur, meter_reset: false,
  });
  const usual = (room: string) => [R(room, "2026-11-01", 900, 1000), R(room, "2026-10-01", 800, 900), R(room, "2026-09-01", 700, 800)];
  const rooms = [
    { id: "spike", status: "occupied" as const },
    { id: "zero", status: "occupied" as const },
    { id: "ok", status: "occupied" as const },
    { id: "todo", status: "occupied" as const },
    { id: "half", status: "occupied" as const },
    { id: "empty", status: "vacant" as const },
  ];
  const input = {
    period: "2026-12-01",
    readings: [R("spike", "2026-12-01", 1000, 1300), R("zero", "2026-12-01", 1000, 1000), R("ok", "2026-12-01", 1000, 1110), R("ok", "2026-12-01", 50, 54, "water"), R("half", "2026-12-01", 1000, 1100)],
    history: [...usual("spike"), ...usual("zero"), ...usual("ok")],
  };

  it("colours a room by its worst meter; no reading → Chưa ghi (rented) or none (no tenant)", () => {
    const m = utilityByRoom(rooms, input);
    expect(m.get("spike")!.state).toBe("alert");
    expect(m.get("zero")!.state).toBe("low");
    expect(m.get("ok")!.state).toBe("normal");
    expect(m.get("todo")!.state).toBe("missing");
    expect(m.get("half")!.state).toBe("missing"); // electricity in, water forgotten → still Chưa ghi, never green
    expect(m.get("empty")!.state).toBe("none");
  });

  it("carries this period's usage, the usual level and the note per meter", () => {
    const s = utilityByRoom(rooms, input).get("spike")!;
    expect(s.electricity).toEqual({ usage: 300, usual: 100, note: "Tăng 3× so với mức thường", flagged: true });
    expect(s.water).toBeNull();
    expect(utilityByRoom(rooms, input).get("ok")!.water).toMatchObject({ usage: 4, usual: null, flagged: false });
  });

  it("toRooms3D defaults to none without utility data, and attaches it when given", () => {
    const room = { id: "spike", code: "101", building_id: "b1", floor_id: null, status: "occupied", activeContractId: "c1", currentTenantName: null,
      occupantCount: 1, max_occupants: 2, area_m2: null, base_rent_amount: 1, deposit_amount: 1, outstandingAmount: 0, contractEndDate: null } as unknown as RoomListItem;
    expect(toRooms3D([room], [], NOW)[0]!.utility.state).toBe("none");
    expect(toRooms3D([room], [], NOW, input)[0]!.utility.state).toBe("alert");
  });
});

describe("room equipment", () => {
  it("goes to its own room; a room without a list gets none", () => {
    const item = { room_id: "r1", name: "Giường", category: "furniture" as const, quantity: 1, condition: "good" as const };
    const [a, b] = toRooms3D([{ id: "r1", status: "available" }, { id: "r2", status: "available" }] as unknown as RoomListItem[], [], NOW, undefined, [item]);
    expect(a!.assets).toEqual([{ name: "Giường", category: "furniture", quantity: 1, condition: "good" }]);
    expect(b!.assets).toEqual([]);
  });
});
