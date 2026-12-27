import { describe, expect, it } from "vitest";
import { notificationHref } from "./notification-link";

const ID = "11111111-1111-4111-8111-111111111111";

describe("notificationHref", () => {
  it("leads to the page of the area the reader is in", () => {
    const invoice = { type: "invoice_issued", data: { invoiceId: ID } };
    expect(notificationHref("portal", invoice)).toBe(`/portal/invoices/${ID}`);
    expect(notificationHref("dashboard", invoice)).toBe(`/dashboard/invoices/${ID}`);
    expect(notificationHref("portal", { type: "contract_document_issued", data: { contractId: ID } })).toBe(`/portal/contract?c=${ID}`);
    expect(notificationHref("dashboard", { type: "viewing_request", data: {} })).toBe("/dashboard/vacancy");
  });
  it("opens the owner list for a plan request, for admins only", () => {
    expect(notificationHref("admin", { type: "plan_change_requested" })).toBe("/admin/owners");
    expect(notificationHref("dashboard", { type: "plan_change_requested" })).toBeNull();
    expect(notificationHref("dashboard", { type: "transfer_needs_match" })).toBe("/dashboard/payments");
  });
  it("gives no link where the reader has no such page", () => {
    expect(notificationHref("portal", { type: "viewing_request" })).toBeNull();
    expect(notificationHref("portal", { type: "announcement" })).toBeNull();
    expect(notificationHref("admin", { type: "invoice_issued" })).toBeNull();
  });
});
