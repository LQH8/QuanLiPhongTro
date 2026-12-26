import Link from "next/link";
import { Wrench } from "lucide-react";
import { formatRelative, MAINTENANCE_CATEGORY_LABEL, MAINTENANCE_PRIORITY, MAINTENANCE_STATUS } from "@smarthost/shared";
import { MAINTENANCE_CATEGORIES, type MaintenanceCategory } from "@smarthost/types";
import { Card } from "@/components/ui/card";
import { Stagger } from "@/components/motion/stagger";
import { StatusBadge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/states";
import { IconTile } from "@/components/ui/icon-tile";
import { CreateMaintenanceRequestDialog } from "@/components/forms/operations-forms";
import { PortalTitle, SectionTitle } from "@/components/portal/portal-ui";
import { CATEGORY_LOOK, CategoryTile } from "@/components/portal/category-tile";
import { MaintenanceRatingDialog, RatingStars } from "@/components/portal/maintenance-rating-dialog";
import { RepairPhotos } from "@/components/shared/repair-photos";
import { repairPhotoUrls } from "@/lib/server/repair-photos";
import { sp, tenantContext, type SearchParams } from "@/lib/page";
import { cn } from "@/lib/utils";

export const metadata = { title: "Sửa chữa" };

const OPEN = new Set(["open", "assigned", "in_progress"]);
const DONE = new Set(["resolved", "closed"]);

export default async function PortalMaintenancePage({ searchParams }: { searchParams: SearchParams }) {
  const raw = sp(await searchParams, "cat");
  const cat = (MAINTENANCE_CATEGORIES as readonly string[]).includes(raw ?? "") ? (raw as MaintenanceCategory) : undefined;
  const { user, ds } = await tenantContext();
  const [requests, home, contracts] = await Promise.all([ds.listTenantMaintenance(user.id), ds.getTenantHome(user.id), ds.listTenantContracts(user.id)]);
  const living = contracts.filter((c) => c.status === "active" && !c.leftAt);
  const createBtn = living.length ? <CreateMaintenanceRequestDialog rooms={living.map((c) => ({ id: c.room_id, label: `Phòng ${c.roomCode} · ${c.propertyName}`, ownerId: c.owner_id }))} /> : null;
  const shown = cat ? requests.filter((m) => m.category === cat) : requests;
  const photoUrls = await repairPhotoUrls(shown);
  const open = requests.filter((m) => OPEN.has(m.status)).length;
  const count = (c: MaintenanceCategory) => requests.filter((m) => m.category === c).length;

  return (
    <>
      <PortalTitle
        title="Sửa chữa"
        icon={Wrench}
        tone="red"
        sub={[home?.room ? `Phòng ${home.room.code}` : null, open ? `${open} việc đang xử lý` : null].filter(Boolean).join(" · ") || undefined}
        actions={createBtn}
      />

      <nav aria-label="Lọc theo loại sự cố" className="mb-6">
        <ul className="grid grid-cols-3 gap-2.5 sm:grid-cols-6">
          {MAINTENANCE_CATEGORIES.map((c) => {
            const active = cat === c;
            const n = count(c);
            return (
              <li key={c}>
                <Link
                  href={active ? "/portal/maintenance" : `/portal/maintenance?cat=${c}`}
                  aria-current={active ? "true" : undefined}
                  className={cn(
                    "motion-press motion-lift flex min-h-28 flex-col items-center justify-center gap-2 rounded-3xl border bg-surface px-2 py-3 text-center shadow-card",
                    active ? "border-brand ring-2 ring-brand/40" : "border-border",
                  )}
                >
                  <IconTile icon={CATEGORY_LOOK[c].icon} tone={CATEGORY_LOOK[c].tone} size="lg" />
                  <span className="text-[14px] font-bold leading-tight">{MAINTENANCE_CATEGORY_LABEL[c]}</span>
                  <span className="text-[12px] text-muted-foreground-subtle">{n ? `${n} lần báo` : "Chưa báo"}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      <SectionTitle action={cat ? <Link href="/portal/maintenance" className="text-[15px] font-semibold text-secondary hover:text-secondary-hover">Bỏ lọc</Link> : null}>
        {cat ? `Yêu cầu · ${MAINTENANCE_CATEGORY_LABEL[cat]}` : "Yêu cầu của bạn"}
      </SectionTitle>
      <Card>
        {shown.length === 0 ? (
          <EmptyState
            icon={Wrench}
            title={cat ? "Chưa có yêu cầu loại này" : "Chưa báo sửa chữa lần nào"}
            description="Chụp ảnh và mô tả rõ sự cố để kỹ thuật viên chuẩn bị đúng dụng cụ."
            action={createBtn}
          />
        ) : (
          <Stagger as="ul" className="divide-y divide-border">
            {shown.map((m) => (
              <li key={m.id} className="flex flex-wrap items-center gap-3 px-4 py-4 sm:flex-nowrap sm:px-5">
                <CategoryTile category={m.category} />
                <div className="min-w-0 flex-1 basis-[calc(100%-4.5rem)] sm:basis-0">
                  <span className="block text-[17px] font-semibold">{m.title}</span>
                  <span className="block text-[15px] text-muted-foreground-subtle">
                    {MAINTENANCE_CATEGORY_LABEL[m.category]} · {MAINTENANCE_PRIORITY[m.priority].label} · {formatRelative(m.created_at)}
                  </span>
                  {m.resolution_note ? <span className="mt-1 block whitespace-pre-line text-[15px]">Ghi chú: {m.resolution_note}</span> : null}
                  {m.photo_paths.length ? (
                    <div className="mt-2">
                      <RepairPhotos paths={m.photo_paths} urls={photoUrls} title={m.title} />
                    </div>
                  ) : null}
                </div>
                <span className="flex flex-wrap items-center gap-2">
                  <StatusBadge status={m.status} map={MAINTENANCE_STATUS} />
                  {m.rating ? (
                    <RatingStars rating={m.rating} />
                  ) : DONE.has(m.status) && (m.tenant_id === home?.tenant.id || m.reported_by === user.id) ? (
                    <MaintenanceRatingDialog requestId={m.id} title={m.title} />
                  ) : null}
                </span>
              </li>
            ))}
          </Stagger>
        )}
      </Card>
    </>
  );
}
