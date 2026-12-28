import Link from "next/link";
import { FileSignature, LayoutGrid, List, MailCheck, Smartphone, UserCheck, UserMinus, Users, Wallet } from "lucide-react";
import { can, formatVND, TENANT_RESIDENCY } from "@smarthost/shared";
import type { TenantListItem } from "@smarthost/types";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Avatar } from "@/components/ui/avatar";
import { PageHeader } from "@/components/ui/page-header";
import { EmptyState } from "@/components/ui/states";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { IconTile } from "@/components/ui/icon-tile";
import { Segmented } from "@/components/ui/segmented";
import { DataTable } from "@/components/ui/table";
import { Pagination, paginate } from "@/components/ui/pagination";
import { CreateTenantDialog, EditTenantDialog, InviteTenantDialog, type TenantEditValues } from "@/components/forms/people-forms";
import { FilterBar } from "@/components/shared/filter-bar";
import { Stagger } from "@/components/motion/stagger";
import { ContactButtons } from "@/components/owner/contact-buttons";
import { FilterChips } from "@/components/owner/filter-chips";
import { IdCardPreview } from "@/components/owner/id-card-preview";
import { RoomChip } from "@/components/owner/room-chip";
import { ownerContext, sp, type SearchParams } from "@/lib/page";
import { residenceDue } from "@/lib/residence";
import { cn } from "@/lib/utils";

export const metadata = { title: "Người thuê" };

/** App/portal account state: linked (user_id) · invited (pending, unexpired invitation) · none. Word + colour + icon. */
function AccountBadge({ tenant }: { tenant: TenantListItem }) {
  if (tenant.user_id) {
    return (
      <Badge tone="success">
        <Smartphone className="size-3.5" aria-hidden /> Đã có tài khoản
      </Badge>
    );
  }
  if (tenant.pendingInvitationEmail) {
    return (
      <Badge tone="info" className="max-w-full">
        <MailCheck className="size-3.5 shrink-0" aria-hidden />
        <span className="truncate">Đã mời · {tenant.pendingInvitationEmail}</span>
      </Badge>
    );
  }
  return (
    <Badge tone="neutral">
      <UserMinus className="size-3.5" aria-hidden /> Chưa có tài khoản
    </Badge>
  );
}

function editValues(t: TenantListItem): TenantEditValues {
  return {
    tenantId: t.id,
    fullName: t.full_name,
    phone: t.phone,
    email: t.email,
    dateOfBirth: t.date_of_birth,
    gender: t.gender,
    permanentAddress: t.permanent_address,
    residenceRegisteredOn: t.residence_registered_on ?? null,
    residenceExpiresOn: t.residence_expires_on ?? null,
    occupation: t.occupation,
    emergencyContactName: t.emergency_contact_name,
    emergencyContactPhone: t.emergency_contact_phone,
    notes: t.notes,
    idNumberLast4: t.id_number_last4,
  };
}

/** Owner/manager actions on one renter: edit + invite (hidden once the account is linked). Cards pass `outline` so both match the contact buttons. */
function TenantActions({ tenant, variant }: { tenant: TenantListItem; variant?: "outline" }) {
  const cls = variant ? "h-10 gap-1.5" : undefined;
  return (
    <span className={cn("flex flex-wrap items-center", variant ? "gap-2" : "gap-1")}>
      <EditTenantDialog tenant={editValues(tenant)} triggerVariant={variant ?? "ghost"} triggerClassName={cls} />
      {tenant.user_id ? null : (
        <InviteTenantDialog
          tenantId={tenant.id}
          tenantName={tenant.full_name}
          email={tenant.pendingInvitationEmail ?? tenant.email}
          reinvite={!!tenant.pendingInvitationEmail}
          triggerVariant={variant ?? "soft"}
          triggerClassName={cls}
        />
      )}
    </span>
  );
}

export default async function TenantsPage({ searchParams }: { searchParams: SearchParams }) {
  const { user, ds, ownerId } = await ownerContext("tenant.view");
  const params = await searchParams;
  const q = sp(params, "q");
  const status = sp(params, "status") === "inactive" ? "inactive" : sp(params, "status") === "active" ? "active" : undefined;
  const canManage = can(user.roles, "tenant.manage");
  const canOpenContracts = can(user.roles, "contract.manage");
  // STAFF reads name + phone only: no residence dates or ID data, so nothing may be concluded from them
  const byResidence = canManage && sp(params, "status") === "residence";
  const chip = byResidence ? "residence" : status;
  const view = sp(params, "view") === "table" ? "table" : "cards";
  const [found, everyone, contracts] = await Promise.all([
    ds.listTenants(ownerId, { search: q, status }),
    ds.listTenants(ownerId),
    ds.listContracts(ownerId, { status: "active" }),
  ]);
  const due = canManage ? residenceDue(everyone, contracts) : { unregistered: [], expiring: [] };
  const dueIds = new Set([...due.unregistered, ...due.expiring]);
  const tenants = byResidence ? found.filter((t) => dueIds.has(t.id)) : found;
  const page = paginate(tenants, sp(params, "page"));
  const createBtn = canManage ? <CreateTenantDialog /> : null;
  const href = (next: { status?: string; view?: string }) => {
    const p = new URLSearchParams();
    if (q) p.set("q", q);
    const s = "status" in next ? next.status : chip;
    const v = "view" in next ? next.view : view;
    if (s) p.set("status", s);
    if (v === "table") p.set("view", "table");
    const str = p.toString();
    return str ? `/dashboard/tenants?${str}` : "/dashboard/tenants";
  };
  const renting = everyone.filter((t) => t.activeContractId).length;
  const inDebt = everyone.filter((t) => t.outstandingAmount > 0);
  const debtTotal = inDebt.reduce((s, t) => s + t.outstandingAmount, 0);

  return (
    <>
      <PageHeader title="Khách thuê" eyebrow={`${everyone.length} người · ${renting} đang thuê`} actions={createBtn} />

      {/* Summary strip: three different facts, three different shapes */}
      <div className="mb-5 grid gap-3 sm:grid-cols-3">
        <div className="flex items-center gap-3 rounded-2xl bg-brand-soft px-4 py-3 ring-1 ring-inset ring-brand/15">
          <IconTile icon={UserCheck} tone="teal" />
          <p className="leading-tight">
            <span className="block font-display text-[24px] font-extrabold tabular-nums text-brand-strong">{renting}</span>
            <span className="text-[13px] font-medium text-brand-strong">đang ở trong phòng</span>
          </p>
        </div>
        <Link href={href({ status: "inactive" })} className="motion-press flex items-center gap-3 rounded-2xl border border-border bg-surface px-4 py-3 shadow-card hover:shadow-lift">
          <IconTile icon={UserMinus} tone="gray" />
          <p className="leading-tight">
            <span className="block font-display text-[24px] font-extrabold tabular-nums">{everyone.length - renting}</span>
            <span className="text-[13px] text-muted-foreground-subtle">không có hợp đồng</span>
          </p>
        </Link>
        <div className="flex items-center gap-3 rounded-2xl bg-danger-soft px-4 py-3 ring-1 ring-inset ring-danger/15">
          <IconTile icon={Wallet} tone="red" />
          <p className="min-w-0 leading-tight">
            <span className="block truncate font-display text-[20px] font-extrabold tabular-nums text-danger-strong">{formatVND(debtTotal)}</span>
            <span className="text-[13px] font-medium text-danger-strong">{inDebt.length} người còn nợ</span>
          </p>
        </div>
      </div>

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <FilterChips
          label="Lọc khách thuê"
          items={[
            { href: href({ status: undefined }), label: "Tất cả", active: !chip },
            { href: href({ status: "active" }), label: "Đang thuê", active: status === "active" },
            { href: href({ status: "inactive" }), label: "Đã chuyển đi", active: status === "inactive" },
            ...(canManage ? [{ href: href({ status: "residence" }), label: "Cần khai báo tạm trú", active: byResidence, count: dueIds.size }] : []),
          ]}
        />
        <Segmented
          label="Cách hiển thị"
          size="sm"
          value={view}
          items={[
            { value: "cards", label: <><LayoutGrid className="size-4" aria-hidden /> Thẻ</>, href: href({ view: "cards" }) },
            { value: "table", label: <><List className="size-4" aria-hidden /> Bảng</>, href: href({ view: "table" }) },
          ]}
        />
      </div>

      <Card>
        <FilterBar
          action="/dashboard/tenants"
          search={{ name: "q", placeholder: "Tìm tên, số điện thoại…", defaultValue: q }}
          extra={
            <>
              {chip ? <input type="hidden" name="status" value={chip} /> : null}
              {view === "table" ? <input type="hidden" name="view" value="table" /> : null}
            </>
          }
        />
        {tenants.length === 0 ? (
          <EmptyState
            icon={Users}
            title={byResidence && !q ? "Đã khai báo tạm trú đủ" : q || chip ? "Không tìm thấy khách thuê" : "Chưa có khách thuê"}
            description={byResidence && !q ? "Không còn khách nào ở từ 30 ngày mà chưa khai báo." : q || chip ? "Thử bỏ bộ lọc hoặc tìm bằng số điện thoại." : "Thêm khách thuê để lập hợp đồng và gửi hóa đơn."}
            action={createBtn}
          />
        ) : view === "table" ? (
          <>
            <DataTable
              caption="Danh sách khách thuê"
              rows={page.items}
              rowKey={(t) => t.id}
              columns={[
                {
                  key: "name",
                  header: "Khách thuê",
                  primary: true,
                  cell: (t) => (
                    <span className="flex items-center gap-2.5">
                      <Avatar name={t.full_name} className="size-10 text-sm" />
                      <span>
                        <span className="block font-semibold">{t.full_name}</span>
                        <span className="block text-[13px] tabular-nums text-muted-foreground-subtle">{t.phone}</span>
                      </span>
                    </span>
                  ),
                },
                { key: "room", header: "Phòng", cell: (t) => (t.roomCode ? <span className="font-semibold">{t.roomCode}</span> : "—") },
                ...(canManage
                  ? [{ key: "id", header: "Giấy tờ", hideOnMobile: true, cell: (t: TenantListItem) => <IdCardPreview last4={t.id_number_last4} consentAt={t.id_consent_at} /> }]
                  : []),
                { key: "status", header: "Trạng thái", cell: (t) => <StatusBadge status={t.activeContractId ? "renting" : "none"} map={TENANT_RESIDENCY} /> },
                { key: "account", header: "Tài khoản app", hideOnMobile: true, cell: (t) => <AccountBadge tenant={t} /> },
                {
                  key: "debt",
                  header: "Còn nợ",
                  align: "right",
                  cell: (t) => (t.outstandingAmount ? <span className="font-semibold tabular-nums text-danger-strong">{formatVND(t.outstandingAmount)}</span> : <span className="text-muted-foreground">—</span>),
                },
                ...(canManage ? [{ key: "actions", header: "Thao tác", cell: (t: TenantListItem) => <TenantActions tenant={t} /> }] : []),
              ]}
            />
            <Pagination {...page} basePath="/dashboard/tenants" params={{ q, status: chip, view: "table" }} />
          </>
        ) : (
          <>
            <Stagger as="ul" className="grid gap-3 p-3 sm:grid-cols-2 xl:grid-cols-3" aria-label="Danh sách khách thuê">
              {page.items.map((t) => (
                <li key={t.id} className="min-w-0">
                  <article className="motion-lift flex h-full min-w-0 flex-col gap-3 rounded-2xl border border-border bg-surface p-4">
                    <div className="flex items-start gap-3">
                      <Avatar name={t.full_name} className="size-12 text-[15px]" />
                      <div className="min-w-0 flex-1">
                        <h2 className="truncate text-[17px] font-semibold">{t.full_name}</h2>
                        <p className="text-[15px] tabular-nums text-muted-foreground-subtle">{t.phone}</p>
                      </div>
                      {t.roomCode ? <RoomChip code={t.roomCode} tone="teal" className="h-10 min-w-12 text-sm" /> : null}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusBadge status={t.activeContractId ? "renting" : "none"} map={TENANT_RESIDENCY} />
                      {dueIds.has(t.id) ? <Badge tone="warning">{t.residence_registered_on ? "Tạm trú sắp hết hạn" : "Chưa khai báo tạm trú"}</Badge> : null}
                      {t.outstandingAmount ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-danger-soft px-2.5 py-0.5 text-[13px] font-semibold tabular-nums text-danger-strong">
                          Còn nợ {formatVND(t.outstandingAmount)}
                        </span>
                      ) : null}
                    </div>
                    {/* facts as chips (CCCD, consent, app account) — no actions mixed in */}
                    <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                      {canManage ? <IdCardPreview last4={t.id_number_last4} consentAt={t.id_consent_at} /> : null}
                      <AccountBadge tenant={t} />
                    </div>
                    {/* actions: one button style (outline, same height); contact first, then record management */}
                    <div className="mt-auto space-y-2 border-t border-border pt-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <ContactButtons phone={t.phone} name={t.full_name} />
                        {t.activeContractId && canOpenContracts ? (
                          <Link href="/dashboard/contracts?status=active" className={cn(buttonVariants({ variant: "outline", size: "sm" }), "h-10 gap-1.5")}>
                            <FileSignature className="size-4 text-info-strong" aria-hidden /> Hợp đồng
                          </Link>
                        ) : null}
                      </div>
                      {canManage ? <TenantActions tenant={t} variant="outline" /> : null}
                    </div>
                  </article>
                </li>
              ))}
            </Stagger>
            <Pagination {...page} basePath="/dashboard/tenants" params={{ q, status: chip }} />
          </>
        )}
      </Card>
    </>
  );
}
