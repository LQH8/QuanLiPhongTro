/**
 * Contract status as the user should SEE it today. Nothing in the database flips an `active` contract to `expired`
 * when its end date passes (the owner decides: renew, or terminate on move-out), so a screen that shows the raw status
 * would say "Đang hiệu lực" next to "quá hạn 48 ngày". Display only — the stored status is unchanged and the contract
 * can still be renewed or terminated.
 */
import type { ContractStatus, RentalContract } from "@smarthost/types";
import { todayVN } from "./dates";

export function displayContractStatus(
  contract: Pick<RentalContract, "status" | "end_date">,
  now: Date = new Date(),
): ContractStatus {
  return contract.status === "active" && contract.end_date < todayVN(now) ? "expired" : contract.status;
}
