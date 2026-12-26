import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { cancelEmployeeInvite, saveRoomServices, updateEmployee } from "./owner-ops";

const ID = "11111111-1111-4111-8111-111111111111";
const OWNER = "22222222-2222-4222-8222-222222222222";
const client = (result: { data?: unknown; error?: unknown }) => {
  const rpc = vi.fn().mockResolvedValue({ data: null, error: null, ...result });
  return { rpc, c: { rpc } as unknown as SupabaseClient };
};

describe("updateEmployee", () => {
  const input = { employeeId: ID, fullName: " Tâm ", role: "STAFF" as const, propertyIds: [ID] };
  it("sends the edited fields to the database function", async () => {
    const { rpc, c } = client({ data: ID });
    expect(await updateEmployee(c, OWNER, input)).toEqual({ ok: true, data: { id: ID } });
    expect(rpc).toHaveBeenCalledWith("update_employee", { p_employee_id: ID, p_full_name: "Tâm", p_phone: null, p_role: "STAFF", p_property_ids: [ID] });
  });
  it("STAFF needs a property, a MANAGER does not", async () => {
    const { rpc, c } = client({ data: ID });
    expect(await updateEmployee(c, OWNER, { ...input, propertyIds: [] })).toMatchObject({ ok: false, error: { fieldErrors: { propertyIds: ["Chọn ít nhất một khu trọ"] } } });
    expect(rpc).not.toHaveBeenCalled();
    expect((await updateEmployee(c, OWNER, { ...input, role: "MANAGER", propertyIds: [] })).ok).toBe(true);
  });
});

describe("cancelEmployeeInvite", () => {
  it("maps an already accepted invitation and a missing migration", async () => {
    expect(await cancelEmployeeInvite(client({ error: { code: "P0001", message: "INVALID_STATE" } }).c, OWNER, { employeeId: ID })).toMatchObject({ error: { code: "CONFLICT" } });
    expect(await cancelEmployeeInvite(client({ error: { code: "PGRST202" } }).c, OWNER, { employeeId: ID })).toMatchObject({ error: { code: "NOT_CONFIGURED" } });
  });
});

describe("saveRoomServices", () => {
  it("sends the whole list; a blank price follows the price list", async () => {
    const { rpc, c } = client({ data: 1 });
    expect(await saveRoomServices(c, OWNER, { roomId: ID, services: [{ serviceId: ID }] })).toEqual({ ok: true, data: { count: 1 } });
    expect(rpc).toHaveBeenCalledWith("save_room_services", { p_room_id: ID, p_services: [{ service_id: ID, unit_price_amount: null }] });
  });
  it("refuses the same service twice", async () => {
    const { rpc, c } = client({ data: 2 });
    expect((await saveRoomServices(c, OWNER, { roomId: ID, services: [{ serviceId: ID }, { serviceId: ID }] })).ok).toBe(false);
    expect(rpc).not.toHaveBeenCalled();
  });
});
