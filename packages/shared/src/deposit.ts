/**
 * Quyết toán cọc — the same money rule as public.settle_deposit (migration 20261227000100), for display only:
 * the deposit pays open invoices (oldest due first), then the damage charges; what is left is the refund.
 * The database result is the one that counts; this only previews it on screen.
 */
export interface SettlementPreview {
  deposit: number;
  debtOffset: number;
  damage: number;
  damageCovered: number;
  refund: number;
  /** damage beyond the deposit — still owed by the renter */
  damageUnpaid: number;
}

export function previewSettlement(input: { deposit: number; openDebts: readonly number[]; damage: number }): SettlementPreview {
  const deposit = Math.max(0, Math.trunc(input.deposit));
  let avail = deposit;
  let debtOffset = 0;
  for (const debt of input.openDebts) {
    if (avail <= 0) break;
    const take = Math.min(avail, Math.max(0, Math.trunc(debt)));
    debtOffset += take;
    avail -= take;
  }
  const damage = Math.max(0, Math.trunc(input.damage));
  const damageCovered = Math.min(avail, damage);
  return { deposit, debtOffset, damage, damageCovered, refund: avail - damageCovered, damageUnpaid: damage - damageCovered };
}
