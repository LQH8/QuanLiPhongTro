import "server-only";
import { mutations } from "@smarthost/api-client";
import { currentRent, ROOM_ASSET_CONDITION, todayVN, type ContractDocInput } from "@smarthost/shared";
import type { SessionUser, SmartHostDataSource } from "@smarthost/types";
import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Inputs for an UNSAVED preview of the contract document. Live data: the same collector the issue action uses.
 * Demo: built from the read-only data source (no utility rates there → "theo đơn giá ghi trên phiếu báo"; the sample
 * landlord has no address, so the preview honestly shows that gap).
 */
export async function contractPreviewInput(
  opts: { user: SessionUser; contractId: string } & ({ demo: true; ds: SmartHostDataSource } | { demo: false; supabase: SupabaseClient }),
): Promise<ContractDocInput | null> {
  const ownerId = opts.user.ownerId;
  if (!ownerId) return null;
  if (!opts.demo) {
    const r = await mutations.collectContractDocInput(opts.supabase, ownerId, opts.contractId, todayVN());
    return r.ok ? r.data : null;
  }
  const ds = opts.ds;
  const contract = (await ds.listContracts(ownerId)).find((c) => c.id === opts.contractId);
  if (!contract) return null;
  const [room, properties, tenants, banks] = await Promise.all([
    ds.getRoom(ownerId, contract.room_id),
    ds.listProperties(ownerId),
    ds.listTenants(ownerId),
    ds.listBankAccounts(ownerId),
  ]);
  if (!room) return null;
  const property = properties.find((p) => p.id === room.property_id);
  const primary = tenants.find((t) => t.id === contract.primary_tenant_id);
  const bank = banks.find((b) => b.is_default) ?? banks[0];
  return {
    issuedOn: todayVN(),
    contract: {
      contractNo: contract.contract_no,
      startDate: contract.start_date,
      endDate: contract.end_date,
      rentAmount: currentRent(contract),
      depositAmount: contract.deposit_amount,
      billingDay: contract.billing_day,
      paymentDueDays: contract.payment_due_days,
      depositRefundDays: contract.deposit_refund_days ?? 30,
      noticeDays: contract.notice_days ?? 30,
      paymentMethod: contract.payment_method ?? "bank_transfer",
      terms: contract.terms,
    },
    landlord: { fullName: opts.user.fullName || "Bên cho thuê", address: null, phone: null },
    tenants: [
      {
        fullName: contract.primaryTenantName,
        address: primary?.permanent_address ?? null,
        phone: contract.primaryTenantPhone,
        dateOfBirth: primary?.date_of_birth ?? null,
        idLast4: primary?.id_number_last4 ?? null,
        isPrimary: true,
      },
    ],
    premises: {
      propertyName: room.propertyName,
      address: [property?.address, property?.ward, property?.district].filter(Boolean).join(", "),
      province: property?.province ?? null,
      buildingName: room.buildingName,
      floorName: room.floorName,
      roomCode: room.code,
      areaM2: room.area_m2 === null ? null : Number(room.area_m2),
      maxOccupants: room.max_occupants,
      assets: room.assets.map((a) => ({ name: a.name, quantity: a.quantity, condition: ROOM_ASSET_CONDITION[a.condition]?.label ?? a.condition })),
    },
    money: {
      bank: bank ? { bankName: bank.bank_name, accountNumber: bank.account_number, accountName: bank.account_name } : null,
      electricity: "theo đơn giá ghi trên phiếu báo hằng tháng",
      water: "theo đơn giá ghi trên phiếu báo hằng tháng",
      services: room.services.map((s) => ({
        name: s.service.pricing_type === "per_person" ? `${s.service.name} (mỗi người)` : s.service.name,
        amount: s.unitPriceAmount * s.quantity,
      })),
    },
  };
}
