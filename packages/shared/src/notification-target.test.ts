import { describe, expect, it } from "vitest";
import { notificationTarget } from "./notification-target";

const ID = "11111111-1111-4111-8111-111111111111";

describe("notificationTarget", () => {
  it("opens the invoice or contract it is about", () => {
    expect(notificationTarget({ type: "invoice_due_soon", data: { invoiceId: ID } })).toEqual({ screen: "invoice", id: ID });
    expect(notificationTarget({ type: "payment_received", data: { invoiceId: ID } })).toEqual({ screen: "invoice", id: ID });
    expect(notificationTarget({ type: "owner_payment_received", data: { invoiceId: ID } })).toEqual({ screen: "invoice", id: ID });
    expect(notificationTarget({ type: "transfer_needs_match" })?.screen).toBe("payments");
    expect(notificationTarget({ type: "plan_change_requested" })?.screen).toBe("plan_requests");
    expect(notificationTarget({ type: "contract_amendment_proposed", data: { contractId: ID } })).toEqual({ screen: "contract", id: ID });
    expect(notificationTarget({ type: "handover_completed", data: { contractId: ID } })?.screen).toBe("contract");
  });
  it("falls back to the list without a usable id, and to nothing for other messages", () => {
    expect(notificationTarget({ type: "invoice_issued", data: { invoiceId: "../admin" } })).toEqual({ screen: "invoice", id: null });
    expect(notificationTarget({ type: "maintenance_update", data: null })).toEqual({ screen: "maintenance", id: null });
    expect(notificationTarget({ type: "announcement", data: {} })).toBeNull();
    expect(notificationTarget({ type: "employee_joined" })?.screen).toBe("employees");
    expect(notificationTarget({ type: "employee_updated" })?.screen).toBe("my_account");
    expect(notificationTarget({ type: "employee_locked" })).toBeNull();
    expect(notificationTarget({ type: "readings_waiting" })?.screen).toBe("utilities");
    expect(notificationTarget({ type: "maintenance_unassigned" })?.screen).toBe("maintenance");
  });
});
