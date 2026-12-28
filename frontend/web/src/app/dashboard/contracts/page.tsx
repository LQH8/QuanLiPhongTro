import Link from "next/link";
import { CalendarClock, FileSignature, Users } from "lucide-react";
import { CONTRACT_STATUSES, type ContractStatus } from "@smarthost/types";
import { CONTRACT_STATUS, currentRent, displayContractStatus, formatDate, formatVND, todayVN } from "@smarthost/shared";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Avatar } from "@/components/ui/avatar";
import { HeroCard, HeroChip } from "@/components/ui/hero-card";
import { PageHeader } from "@/components/ui/page-header";
import { EmptyState } from "@/components/ui/states";
import { StatusBadge } from "@/components/ui/badge";
import { VerifiedBadge } from "@/components/ui/seal";
import { CreateContractDialog, CreateTenantDialog, InviteTenantDialog } from "@/components/forms/people-forms";
import { CoTenantsButton, MoveOutButton, MoveOutProvider } from "@/components/owner/move-out";
import { TransferButton, TransferProvider } from "@/components/owner/transfer-room";
import { HandoverButton } from "@/components/owner/handover/handover-dialog";
import { RenewContractDialog } from "@/components/forms/contract-renew-form";
import { AnimatedNumber } from "@/components/motion/animated-number";
import { Stagger } from "@/components/motion/stagger";
import { ContactButtons } from "@/components/owner/contact-buttons";
import { ContractDaysLeft, ContractTimeline } from "@/components/owner/contract-timeline";
import { FilterChips } from "@/components/owner/filter-chips";
import { RoomChip } from "@/components/owner/room-chip";
import { ContractRequestsCard } from "@/components/owner/contract-requests";
import { ContractDocumentsDialog } from "@/components/owner/contract-documents-dialog";
import { ownerContext, sp, type SearchParams } from "@/lib/page";
import { amendmentsFor } from "@/lib/amendments";
import { cn } from "@/lib/utils";

export const metadata = { title: "Hợp đồng" };

/** "Sắp hết hạn" = active and ending within this many days (same window as the dashboard's task list). */
const EXPIRING_DAYS = 30;

export default async function ContractsPage({ searchParams }: { searchParams: SearchParams }) {
  const { ds, ownerId } = await ownerContext("contract.manage");
  const canManage = true; // page already requires contract.manage
  const params = await searchParams;
  const raw = sp(params, "status");
  const expiringFilter = raw === "expiring";
  const status = raw && (CONTRACT_STATUSES as readonly string[]).includes(raw) ? (raw as ContractStatus) : undefined;
  const [stored, rooms, tenants, requests] = await Promise.all([
    ds.listContracts(ownerId),
    ds.listRooms(ownerId, { status: "vacant" }),
    ds.listTenants(ownerId),
    ds.listContractRequests(ownerId, { status: "pending" }).catch(() => []),
  ]);
  const amendments = await amendmentsFor(stored.filter((c) => c.status === "active").map((c) => c.id));
  const pendingAnnex = new Map(amendments.filter((a) => a.status === "proposed").map((a) => [a.contract_id, a]));
  // badge / tabs / counts use the status as of today (active past its end date → "Hết hạn"); actions keep the stored one
  const all = stored.map((c) => ({ ...c, shownStatus: displayContractStatus(c) }));
  const tenantById = new Map(tenants.map((t) => [t.id, t]));
  const isExpiring = (c: (typeof all)[number]) => c.shownStatus === "active" && c.daysUntilEnd <= EXPIRING_DAYS;
  const expiring = all.filter(isExpiring);
  const contracts = expiringFilter
    ? [...expiring].sort((a, b) => a.daysUntilEnd - b.daysUntilEnd)
    : status
      ? all.filter((c) => c.shownStatus === status)
      : all;
  const active = all.filter((c) => c.shownStatus === "active");
  const monthlyRent = active.reduce((s, c) => s + currentRent(c), 0);
  // people still living there = every stored-active contract, lapsed or not (same count as the tenants page)
  const occupants = all.filter((c) => c.status === "active").reduce((s, c) => s + c.occupantCount, 0);
  const freeTenants = tenants.filter((t) => !t.activeContractId);
  const canCreate = rooms.length > 0 && freeTenants.length > 0;
  // Keep the action discoverable: when preconditions are missing show it disabled with the reason (QA BUG-001).
  const roomOptions = rooms.map((r) => ({ id: r.id, label: `${r.code} · ${r.buildingName}`, rent: r.base_rent_amount, deposit: r.deposit_amount }));
  // old contract → the one its renter moved to (the deposit is there now)
  const movedTo = new Map(stored.flatMap((c) => (c.transferred_from ? [[c.transferred_from, c] as const] : [])));
  const createBtn = canCreate ? (
    <CreateContractDialog
      rooms={roomOptions}
      tenants={freeTenants.map((t) => ({ id: t.id, name: t.full_name, phone: t.phone }))}
    />
  ) : (
    <Button disabled aria-describedby="contract-create-hint">
      Tạo hợp đồng
    </Button>
  );
  return (
    <TransferProvider ownerId={ownerId} rooms={roomOptions}>
    <MoveOutProvider ownerId={ownerId}>
      <PageHeader title="Hợp đồng" actions={
          <>
            {createBtn}
            {rooms.length === 0 ? (
              <Link href="/dashboard/rooms" className={buttonVariants({ variant: "secondary" })}>
                Xem phòng
              </Link>
            ) : freeTenants.length === 0 ? (
              <CreateTenantDialog />
            ) : null}
          </>
        }
      />
      {!canCreate ? (
        <p id="contract-create-hint" className="-mt-3 mb-4 text-[15px] text-muted-foreground-subtle">
          {rooms.length === 0 ? "Chưa có phòng trống. Thêm phòng hoặc làm trả phòng trước khi tạo hợp đồng." : "Thêm người thuê trước, rồi tạo hợp đồng cho họ."}
        </p>
      ) : null}

      {active.length ? (
        <HeroCard className="mb-5 grid animate-fade-up gap-5 sm:grid-cols-[1fr_auto] sm:items-end">
          <div className="relative">
            <p className="text-[15px] font-semibold text-hero-muted">Tiền phòng mỗi tháng từ {active.length} hợp đồng đang hiệu lực</p>
            <p className="mt-1.5 font-display text-[36px] font-extrabold leading-none tracking-tight tabular-nums sm:text-[44px]">
              <AnimatedNumber value={monthlyRent} />
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <HeroChip>
                <Users className="size-4" aria-hidden /> {occupants} người đang ở
              </HeroChip>
              <HeroChip>
                <FileSignature className="size-4" aria-hidden /> {active.filter((c) => c.signed_at).length} đã đủ chữ ký
              </HeroChip>
            </div>
          </div>
          <Link
            href="/dashboard/contracts?status=expiring"
            className={cn(
              "motion-press relative flex items-center gap-3 rounded-2xl px-4 py-3 ring-1 ring-inset transition-colors",
              expiring.length ? "bg-surface text-foreground ring-transparent shadow-card hover:shadow-lift" : "bg-hero-foreground/10 text-hero-foreground ring-hero-foreground/20",
            )}
          >
            <span className={cn("grid size-11 place-items-center rounded-xl", expiring.length ? "bg-coral-soft text-coral-strong" : "bg-hero-foreground/15")}>
              <CalendarClock className="size-5" aria-hidden />
            </span>
            <span className="leading-tight">
              <span className="block font-display text-[22px] font-extrabold tabular-nums">{expiring.length}</span>
              <span className="text-[13px] font-semibold">sắp hết hạn ({EXPIRING_DAYS} ngày)</span>
            </span>
          </Link>
        </HeroCard>
      ) : null}

      <ContractRequestsCard requests={requests} />

      <FilterChips
        label="Lọc theo trạng thái"
        className="mb-4"
        items={[
          { href: "/dashboard/contracts", label: "Tất cả", count: all.length, active: !status && !expiringFilter },
          { href: "/dashboard/contracts?status=expiring", label: "Sắp hết hạn", count: expiring.length, active: expiringFilter },
          ...CONTRACT_STATUSES.filter((s) => s === status || all.some((c) => c.shownStatus === s)).map((s) => ({
            href: `/dashboard/contracts?status=${s}`,
            label: CONTRACT_STATUS[s].label,
            count: all.filter((c) => c.shownStatus === s).length,
            active: status === s,
          })),
        ]}
      />
      {contracts.length === 0 ? (
        <Card>
          <EmptyState
            icon={expiringFilter ? CalendarClock : FileSignature}
            title={expiringFilter ? "Không có hợp đồng sắp hết hạn" : "Không có hợp đồng"}
            description={expiringFilter ? `Không hợp đồng nào kết thúc trong ${EXPIRING_DAYS} ngày tới.` : "Hợp đồng mới sẽ hiện ở đây sau khi bạn tạo."}
          />
        </Card>
      ) : (
        <Stagger as="ul" className="grid gap-3 lg:grid-cols-2">
          {contracts.map((c) => {
            const signed = c.shownStatus === "active" && c.signed_at;
            const lapsed = c.shownStatus === "expired";
            const soon = isExpiring(c);
            return (
              <li key={c.id}>
                <Card interactive accent={soon || lapsed ? "coral" : c.shownStatus === "active" ? "info" : undefined} className="flex h-full flex-col gap-3 p-4 pt-5">
                  <div className="flex items-start gap-3">
                    <RoomChip code={c.roomCode} tone={c.shownStatus === "active" ? "sky" : "gray"} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[17px] font-semibold">{c.primaryTenantName}</p>
                      <p className="text-[13px] text-muted-foreground-subtle">
                        {c.contract_no} · {c.occupantCount} người · {c.buildingName}
                      </p>
                    </div>
                    <span className="shrink-0 text-right">
                      <span className="block font-bold tabular-nums">{formatVND(currentRent(c))}</span>
                      <span className="text-[12px] text-muted-foreground">/tháng · cọc {formatVND(c.deposit_amount)}</span>
                      {c.next_rent_amount != null && c.next_rent_from && c.next_rent_from > todayVN() ? (
                        <span className="block text-[12px] font-semibold text-info-strong">
                          {formatVND(c.next_rent_amount)} từ {formatDate(c.next_rent_from)}
                        </span>
                      ) : null}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {signed ? (
                      <VerifiedBadge tone="primary" label={`Hợp đồng ${c.contract_no} đã ký, hiệu lực đến ${formatDate(c.end_date)}`}>
                        Đã ký · đến {formatDate(c.end_date)}
                      </VerifiedBadge>
                    ) : (
                      <StatusBadge status={c.shownStatus} map={CONTRACT_STATUS} />
                    )}
                    {c.shownStatus === "active" && !c.signed_at ? (
                      <span className="rounded-full bg-warning-soft px-2.5 py-0.5 text-[13px] font-semibold text-warning-strong">Chưa đủ chữ ký</span>
                    ) : null}
                    <ContractDaysLeft contract={c} />
                  </div>
                  <ContractTimeline contract={c} />
                  <div className="mt-auto flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
                    <span className="flex min-w-0 items-center gap-2 text-[15px] text-muted-foreground-subtle">
                      <Avatar name={c.primaryTenantName} className="size-8" />
                      <span className="tabular-nums">
                        {formatDate(c.start_date)} – {formatDate(c.end_date)}
                      </span>
                    </span>
                    {c.status === "active" ? (
                      <span className="flex flex-wrap items-center gap-1">
                        <ContactButtons phone={c.primaryTenantPhone} name={c.primaryTenantName} />
                        {(() => {
                          // primary renter without an app account yet → invite from here too (tenants page stays the main place)
                          const t = tenantById.get(c.primary_tenant_id);
                          return t && !t.user_id ? (
                            <InviteTenantDialog tenantId={t.id} tenantName={t.full_name} email={t.pendingInvitationEmail ?? t.email} reinvite={!!t.pendingInvitationEmail} />
                          ) : null;
                        })()}
                        {canManage ? (
                          <ContractDocumentsDialog
                            ownerId={ownerId}
                            contract={{
                              id: c.id,
                              contractNo: c.contract_no,
                              roomCode: c.roomCode,
                              primaryTenantId: c.primary_tenant_id,
                              primaryTenantName: c.primaryTenantName,
                              signedAt: c.signed_at,
                            }}
                          />
                        ) : null}
                        {canManage ? (
                          <RenewContractDialog
                            contract={{ id: c.id, contractNo: c.contract_no, roomCode: c.roomCode, endDate: c.end_date, rentAmount: currentRent(c), depositAmount: c.deposit_amount }}
                            pending={pendingAnnex.get(c.id)}
                          />
                        ) : null}
                        {canManage ? (
                          <CoTenantsButton
                            contractId={c.id}
                            roomCode={c.roomCode}
                            count={c.occupantCount}
                            candidates={freeTenants.map((t) => ({ id: t.id, name: t.full_name, phone: t.phone }))}
                          />
                        ) : null}
                        {canManage ? <HandoverButton contractId={c.id} ownerId={ownerId} kind="move_in" label="Nhận phòng" /> : null}
                        {canManage ? <TransferButton contractId={c.id} contractNo={c.contract_no} roomCode={c.roomCode} /> : null}
                        {canManage ? <MoveOutButton contractId={c.id} contractNo={c.contract_no} roomCode={c.roomCode} /> : null}
                      </span>
                    ) : movedTo.has(c.id) ? (
                      <span className="flex flex-wrap items-center gap-2 text-[14px] text-muted-foreground-subtle">
                        Đã chuyển sang phòng {movedTo.get(c.id)!.roomCode}, cọc chuyển theo
                        <HandoverButton contractId={c.id} ownerId={ownerId} kind="move_out" label="Biên bản trả phòng" />
                      </span>
                    ) : c.status === "terminated" && canManage ? (
                      <HandoverButton contractId={c.id} ownerId={ownerId} kind="move_out" variant="soft" />
                    ) : null}
                  </div>
                </Card>
              </li>
            );
          })}
        </Stagger>
      )}
    </MoveOutProvider>
    </TransferProvider>
  );
}
