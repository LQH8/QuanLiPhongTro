import { FileSignature } from "lucide-react";
import { CONTRACT_STATUSES, type ContractStatus } from "@smarthost/types";
import { CONTRACT_STATUS, formatDate, formatVND } from "@smarthost/shared";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Avatar } from "@/components/ui/avatar";
import { PageHeader } from "@/components/ui/page-header";
import { EmptyState } from "@/components/ui/states";
import { StatusBadge } from "@/components/ui/badge";
import { VerifiedBadge } from "@/components/ui/seal";
import { CreateContractDialog } from "@/components/forms/people-forms";
import { Stagger } from "@/components/motion/stagger";
import { ContactButtons } from "@/components/owner/contact-buttons";
import { ContractDaysLeft, ContractTimeline } from "@/components/owner/contract-timeline";
import { FilterChips } from "@/components/owner/filter-chips";
import { RoomChip } from "@/components/owner/room-chip";
import { ownerContext, sp, type SearchParams } from "@/lib/page";

export const metadata = { title: "Hợp đồng" };

export default async function ContractsPage({ searchParams }: { searchParams: SearchParams }) {
  const { ds, ownerId } = await ownerContext("contract.manage");
  const params = await searchParams;
  const raw = sp(params, "status");
  const status = raw && (CONTRACT_STATUSES as readonly string[]).includes(raw) ? (raw as ContractStatus) : undefined;
  const [all, rooms, tenants] = await Promise.all([ds.listContracts(ownerId), ds.listRooms(ownerId, { status: "vacant" }), ds.listTenants(ownerId)]);
  const contracts = status ? all.filter((c) => c.status === status) : all;
  const freeTenants = tenants.filter((t) => !t.activeContractId);
  const canCreate = rooms.length > 0 && freeTenants.length > 0;
  // Keep the action discoverable: when preconditions are missing show it disabled with the reason (QA BUG-001).
  const createBtn = canCreate ? (
    <CreateContractDialog
      rooms={rooms.map((r) => ({ id: r.id, label: `${r.code} · ${r.buildingName}`, rent: r.base_rent_amount, deposit: r.deposit_amount }))}
      tenants={freeTenants.map((t) => ({ id: t.id, name: t.full_name, phone: t.phone }))}
    />
  ) : (
    <Button disabled aria-describedby="contract-create-hint">
      Tạo hợp đồng
    </Button>
  );
  return (
    <>
      <PageHeader title="Hợp đồng" actions={createBtn} />
      {!canCreate ? (
        <p id="contract-create-hint" className="-mt-3 mb-4 text-[15px] text-muted-foreground-subtle">
          {rooms.length === 0 ? "Chưa có phòng trống" : "Chưa có khách nào chờ ký hợp đồng"}
        </p>
      ) : null}
      <FilterChips
        label="Lọc theo trạng thái"
        className="mb-4"
        items={[
          { href: "/dashboard/contracts", label: "Tất cả", count: all.length, active: !status },
          ...CONTRACT_STATUSES.filter((s) => s === status || all.some((c) => c.status === s)).map((s) => ({
            href: `/dashboard/contracts?status=${s}`,
            label: CONTRACT_STATUS[s].label,
            count: all.filter((c) => c.status === s).length,
            active: status === s,
          })),
        ]}
      />
      {contracts.length === 0 ? (
        <Card>
          <EmptyState icon={FileSignature} title="Không có hợp đồng" />
        </Card>
      ) : (
        <Stagger as="ul" className="grid gap-3 lg:grid-cols-2">
          {contracts.map((c) => {
            const signed = c.status === "active" && c.signed_at;
            return (
              <li key={c.id}>
                <Card className="flex h-full flex-col gap-3 p-4">
                  <div className="flex items-start gap-3">
                    <RoomChip code={c.roomCode} tone="navy" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[17px] font-semibold">{c.primaryTenantName}</p>
                      <p className="text-[13px] text-muted-foreground-subtle">
                        {c.contract_no} · {c.occupantCount} người · {c.buildingName}
                      </p>
                    </div>
                    <span className="shrink-0 text-right font-semibold tabular-nums">{formatVND(c.rent_amount)}</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {signed ? (
                      <VerifiedBadge tone="primary" label={`Hợp đồng ${c.contract_no} đã ký, hiệu lực đến ${formatDate(c.end_date)}`}>
                        Đã ký · hiệu lực đến {formatDate(c.end_date)}
                      </VerifiedBadge>
                    ) : (
                      <StatusBadge status={c.status} map={CONTRACT_STATUS} />
                    )}
                    <ContractDaysLeft contract={c} />
                  </div>
                  <ContractTimeline contract={c} />
                  <div className="mt-auto flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
                    <span className="flex min-w-0 items-center gap-2 text-[15px] text-muted-foreground-subtle">
                      <Avatar name={c.primaryTenantName} className="size-8" />
                      {formatDate(c.start_date)} – {formatDate(c.end_date)}
                    </span>
                    {c.status === "active" ? <ContactButtons phone={c.primaryTenantPhone} name={c.primaryTenantName} /> : null}
                  </div>
                </Card>
              </li>
            );
          })}
        </Stagger>
      )}
    </>
  );
}
