import { residenceTasks, todayVN } from "@smarthost/shared";
import type { ContractListItem, TenantListItem } from "@smarthost/types";

/** Renters whose temporary residence needs a look: not registered yet, or the registration is about to run out. */
export function residenceDue(tenants: TenantListItem[], contracts: ContractListItem[], today = todayVN()) {
  return residenceTasks({
    tenants,
    contracts: contracts.map((c) => ({
      start_date: c.start_date,
      status: c.status,
      tenantIds: tenants.filter((t) => t.activeContractId === c.id).map((t) => t.id),
    })),
    today,
  });
}
