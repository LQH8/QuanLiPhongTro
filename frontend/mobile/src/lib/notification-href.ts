import type { Href } from "expo-router";
import type { NotificationTarget } from "@smarthost/shared";

/** Screen a notification opens in the renter app; null = nothing to open. */
export function notificationHref(t: NotificationTarget | null): Href | null {
  if (t?.screen === "invoice") return t.id ? { pathname: "/invoice/[id]", params: { id: t.id } } : "/invoices";
  if (t?.screen === "contract") return t.id ? { pathname: "/contract", params: { c: t.id } } : "/contract";
  return t?.screen === "maintenance" ? "/maintenance" : null;
}
