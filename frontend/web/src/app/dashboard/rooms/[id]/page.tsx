import Link from "next/link";
import { notFound } from "next/navigation";
import { Archive, ChevronRight, DoorOpen, FileSignature, Gauge, ReceiptText, User } from "lucide-react";
import { calcConsumption, can, CONTRACT_STATUS, currentRent, displayInvoiceStatus, formatDate, formatNumber, formatInvoicePeriod, formatPeriod, formatVND, INVOICE_STATUS, UTILITY_LABEL } from "@smarthost/shared";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { IconTile } from "@/components/ui/icon-tile";
import { Avatar } from "@/components/ui/avatar";
import { VerifiedBadge } from "@/components/ui/seal";
import { StatusBadge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/states";
import { EditRoomDialog, RoomQrButton, RoomStatusControl } from "@/components/forms/room-forms";
import { HeroCard } from "@/components/ui/hero-card";
import { BackLink } from "@/components/owner/back-link";
import { ContactButtons } from "@/components/owner/contact-buttons";
import { InfoList } from "@/components/owner/info-list";
import { RoomStatusBadge } from "@/components/owner/room-status-badge";
import { RoomAssetsPanel } from "@/components/owner/room-assets-panel";
import { RoomLifecycleButton } from "@/components/owner/room-lifecycle";
import { RoomPhotosDialog } from "@/components/owner/room-photos-dialog";
import { RoomServicesDialog } from "@/components/owner/room-services-dialog";
import { SharedElement } from "@/components/motion/shared-element";
import { ownerContext } from "@/lib/page";
import { MeterIcon } from "@/components/forms/billing-forms";
import { roomPhotoUrls } from "@/lib/server/room-photos";
import { cn } from "@/lib/utils";

const archivedRoom = (r: { archived_at?: string | null }) => !!r.archived_at;

export default async function RoomDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { user, ds, ownerId } = await ownerContext("room.view");
  const room = await ds.getRoom(ownerId, id);
  if (!room) notFound();
  const canManage = can(user.roles, "room.manage");
  const building = canManage ? (await ds.listBuildings(ownerId)).find((b) => b.id === room.building_id) : undefined;
  const priceList = canManage && !archivedRoom(room) ? (await ds.listServices(ownerId)).filter((s) => s.is_active && s.pricing_type !== "metered") : [];
  const photoUrls = canManage ? await roomPhotoUrls(room.photo_paths ?? []) : {};
  const c = room.activeContract;
  const signed = c && c.status === "active" && c.signed_at;
  const archived = archivedRoom(room);

  return (
    <>
      <BackLink href="/dashboard/rooms">Phòng</BackLink>
      {archived ? (
        <Card className="mb-4 flex flex-wrap items-center gap-3 border-warning/40 bg-warning-soft/60 p-4">
          <IconTile icon={Archive} tone="amber" size="sm" />
          <p className="min-w-0 flex-1 text-[15px]">
            <strong className="font-semibold">Phòng đã ngừng sử dụng từ {formatDate(room.archived_at!)}.</strong>{" "}
            <span className="text-muted-foreground">Phòng không hiện trong danh sách, mô hình 3D và không tính vào gói. Lịch sử bên dưới vẫn giữ nguyên.</span>
          </p>
          {canManage ? <RoomLifecycleButton roomId={room.id} roomCode={room.code} archived /> : null}
        </Card>
      ) : null}
      {/* Same name as the room's map tile / list card: the tile morphs into this header on navigation. */}
      <SharedElement name={`room-${room.id}`}>
        <HeroCard className="mb-5">
          <div className="relative flex flex-wrap items-start justify-between gap-4">
            <div className="flex min-w-0 items-center gap-4">
              <span className="grid h-16 min-w-20 place-items-center rounded-2xl bg-hero-foreground/15 px-3 font-display text-[26px] font-extrabold ring-1 ring-inset ring-hero-foreground/25">
                {room.code}
              </span>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="font-display text-[26px] font-extrabold tracking-tight sm:text-[30px]">Phòng {room.code}</h1>
                  <RoomStatusBadge status={room.status} className="bg-surface" />
                </div>
                <p className="text-[15px] text-hero-muted">
                  {room.buildingName} · {room.floorName ?? "Chưa xếp tầng"}
                </p>
              </div>
            </div>
            {canManage ? (
              <div className="flex flex-wrap gap-2">
                {building ? (
                  <EditRoomDialog
                    building={{ id: building.id, name: building.name, propertyName: building.propertyName, floors: building.floors.map((f) => ({ id: f.id, name: f.name })) }}
                    room={{
                      roomId: room.id,
                      buildingId: room.building_id,
                      floorId: room.floor_id,
                      code: room.code,
                      areaM2: room.area_m2 === null ? null : Number(room.area_m2),
                      baseRentAmount: room.base_rent_amount,
                      depositAmount: room.deposit_amount,
                      maxOccupants: room.max_occupants,
                      amenities: room.amenities ?? [],
                      description: room.description,
                    }}
                  />
                ) : null}
                {/* photo_paths undefined = the database does not have the column yet */}
                {archived || room.photo_paths === undefined ? null : (
                  <RoomPhotosDialog variant="hero" room={{ ownerId, roomId: room.id, code: room.code, photos: room.photo_paths.map((path) => ({ path, url: photoUrls[path] })) }} />
                )}
                {archived ? null : <RoomQrButton roomId={room.id} roomCode={room.code} buildingName={room.buildingName} />}
                {archived ? null : <RoomLifecycleButton roomId={room.id} roomCode={room.code} archived={false} variant="hero" />}
              </div>
            ) : null}
          </div>
          <dl className="relative mt-5 grid grid-cols-3 gap-2 rounded-2xl bg-hero-foreground/10 p-3 ring-1 ring-inset ring-hero-foreground/15 sm:max-w-xl sm:gap-4 sm:p-4">
            <div>
              <dt className="text-[13px] text-hero-muted">Giá thuê</dt>
              <dd className="font-bold tabular-nums sm:text-[17px]">{formatVND(room.base_rent_amount)}</dd>
            </div>
            <div>
              <dt className="text-[13px] text-hero-muted">Tiền cọc</dt>
              <dd className="font-bold tabular-nums sm:text-[17px]">{formatVND(room.deposit_amount)}</dd>
            </div>
            <div>
              <dt className="text-[13px] text-hero-muted">Còn nợ</dt>
              <dd className="font-bold tabular-nums sm:text-[17px]">{room.outstandingAmount > 0 ? formatVND(room.outstandingAmount) : "Không nợ"}</dd>
            </div>
          </dl>
        </HeroCard>
      </SharedElement>

      <div className="grid gap-5 lg:grid-cols-3">
        {/* Current tenant + contract */}
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>
              <IconTile icon={User} tone="teal" size="sm" /> Khách đang ở
            </CardTitle>
            {signed ? (
              <VerifiedBadge tone="primary" label={`Hợp đồng ${c.contract_no} đã ký, hiệu lực đến ${formatDate(c.end_date)}`}>
                Đã ký · hiệu lực đến {formatDate(c.end_date)}
              </VerifiedBadge>
            ) : c ? (
              <StatusBadge status={c.status} map={CONTRACT_STATUS} />
            ) : null}
          </CardHeader>
          {c ? (
            <div className="px-5 pb-5 pt-3">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <Avatar name={c.primaryTenantName} className="size-12 text-[15px]" />
                  <div className="min-w-0">
                    <p className="truncate text-[17px] font-semibold">{c.primaryTenantName}</p>
                    <p className="text-[15px] tabular-nums text-muted-foreground-subtle">
                      {c.primaryTenantPhone} · {c.occupantCount} người
                    </p>
                  </div>
                </div>
                <ContactButtons phone={c.primaryTenantPhone} name={c.primaryTenantName} />
              </div>
              <div className="mt-4 grid gap-x-8 sm:grid-cols-2">
                <InfoList
                  rows={[
                    { label: "Hợp đồng", value: c.contract_no },
                    { label: "Tiền thuê", value: formatVND(currentRent(c)), strong: true },
                  ]}
                />
                <InfoList
                  rows={[
                    { label: "Từ ngày", value: formatDate(c.start_date) },
                    { label: "Đến ngày", value: formatDate(c.end_date) },
                  ]}
                />
              </div>
            </div>
          ) : (
            <EmptyState
              icon={FileSignature}
              title="Phòng chưa có khách"
              action={
                archived || !can(user.roles, "contract.manage") ? undefined : (
                  <Button asChild>
                    <Link href="/dashboard/contracts">Tạo hợp đồng</Link>
                  </Button>
                )
              }
            />
          )}
        </Card>

        {/* Room info */}
        <Card className="lg:col-start-3 lg:row-span-3 lg:row-start-1 lg:self-start">
          <CardHeader>
            <CardTitle>
              <IconTile icon={DoorOpen} tone="sky" size="sm" /> Thông tin phòng
            </CardTitle>
          </CardHeader>
          <div className="space-y-4 px-5 pb-5 pt-2">
            <InfoList
              rows={[
                { label: "Giá thuê", value: formatVND(room.base_rent_amount), strong: true },
                { label: "Tiền cọc", value: formatVND(room.deposit_amount) },
                { label: "Còn nợ", value: formatVND(room.outstandingAmount), tone: room.outstandingAmount > 0 ? "danger" : undefined },
                ...(room.area_m2 ? [{ label: "Diện tích", value: `${room.area_m2} m²` }] : []),
                { label: "Tối đa", value: `${room.max_occupants} người` },
              ]}
            />
            {room.amenities.length ? (
              <div className="flex flex-wrap gap-1.5">
                {room.amenities.map((a) => (
                  <span key={a} className="rounded-full bg-surface-muted px-3 py-1 text-[13px] font-medium">
                    {a}
                  </span>
                ))}
              </div>
            ) : null}
            {room.services.length || (canManage && !archived) ? (
              <div>
                <div className="mb-1 flex items-center justify-between gap-2">
                  <p className="text-[15px] font-semibold">Dịch vụ</p>
                  {canManage && !archived ? (
                    <RoomServicesDialog
                      roomId={room.id}
                      roomCode={room.code}
                      services={priceList.map((s) => ({ id: s.id, name: s.name, unit: s.unit, pricingType: s.pricing_type, unitPriceAmount: Number(s.unit_price_amount) }))}
                      current={room.services.map((s) => ({ serviceId: s.service.id, unitPriceAmount: s.ownPriceAmount ?? null }))}
                    />
                  ) : null}
                </div>
                {room.services.length ? (
                  <InfoList
                    rows={room.services.map((s) => ({
                      label: s.service.is_active ? s.service.name : `${s.service.name} (đang tắt)`,
                      value: `${formatVND(s.unitPriceAmount)}/${s.service.unit}`,
                    }))}
                  />
                ) : (
                  <p className="text-[15px] text-muted-foreground-subtle">Phòng chưa gắn dịch vụ nào.</p>
                )}
              </div>
            ) : null}
            {can(user.roles, "room.manage") && !archived ? <RoomStatusControl roomId={room.id} current={room.status} /> : null}
          </div>
        </Card>

        {/* Handover equipment — the reference list for the move-out settlement */}
        <Card className="lg:col-span-2" id="thiet-bi">
          <RoomAssetsPanel
            roomId={room.id}
            roomCode={room.code}
            initial={room.assets}
            available={room.assetsAvailable}
            canManage={canManage}
            canInspect={canManage || user.roles.includes("STAFF")}
          />
        </Card>

        {/* Recent invoices */}
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>
              <IconTile icon={ReceiptText} tone="teal" size="sm" /> Hóa đơn gần đây
            </CardTitle>
          </CardHeader>
          {room.recentInvoices.length ? (
            <ul className="divide-y divide-border px-2 pb-2">
              {room.recentInvoices.map((i) => {
                // derived status: an unpaid invoice past its due date shows "Quá hạn" even before the nightly job runs
                const shown = displayInvoiceStatus(i);
                return (
                <li key={i.id}>
                  <Link href={`/dashboard/invoices/${i.id}`} aria-label={`${i.invoice_no}, ${formatInvoicePeriod(i)}, ${formatVND(i.total_amount)}, ${shown.label}`} className="flex min-h-14 items-center gap-3 rounded-lg px-3 py-2.5 hover:bg-surface-muted">
                    <span className="min-w-0 flex-1">
                      <span className="block font-semibold">{formatInvoicePeriod(i)}</span>
                      <span className="block text-[13px] text-muted-foreground-subtle">{i.invoice_no}</span>
                    </span>
                    <span className="text-right">
                      <span className="block font-semibold tabular-nums">{formatVND(i.total_amount)}</span>
                      <StatusBadge status={shown.status} map={INVOICE_STATUS} />
                    </span>
                    <ChevronRight className="size-5 shrink-0 text-muted-foreground" aria-hidden />
                  </Link>
                </li>
                );
              })}
            </ul>
          ) : (
            <EmptyState icon={ReceiptText} title="Chưa có hóa đơn" />
          )}
        </Card>

        {/* Recent readings */}
        <Card className="lg:col-span-3">
          <CardHeader>
            <CardTitle>
              <IconTile icon={Gauge} tone="coral" size="sm" /> Chỉ số gần đây
            </CardTitle>
            {archived ? null : (
              <Link href="/dashboard/utilities" className="inline-flex min-h-11 items-center text-sm font-semibold text-secondary hover:underline">
                Ghi điện nước <ChevronRight className="size-4" aria-hidden />
              </Link>
            )}
          </CardHeader>
          {room.recentReadings.length ? (
            <ul className="grid gap-2 px-5 pb-5 pt-2 sm:grid-cols-2 lg:grid-cols-3">
              {room.recentReadings.map((r) => (
                <li key={r.id} className={cn("flex items-center justify-between gap-3 rounded-2xl px-4 py-3 text-[15px]", r.utility_type === "water" ? "bg-info-soft/60" : "bg-coral-soft/60")}>
                  <span>
                    <span className="flex items-center gap-1.5 font-semibold"><MeterIcon type={r.utility_type} />{UTILITY_LABEL[r.utility_type].label}</span>
                    <span className="block text-[13px] text-muted-foreground-subtle">{formatPeriod(r.period)}</span>
                  </span>
                  <span className="text-right tabular-nums">
                    <span className="block font-semibold">
                      {formatNumber(calcConsumption(r))} {UTILITY_LABEL[r.utility_type].unit}
                    </span>
                    <span className="block text-[13px] text-muted-foreground-subtle">
                      {formatNumber(r.previous_value)} → {formatNumber(r.current_value)}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState icon={Gauge} title="Chưa có chỉ số" />
          )}
        </Card>
      </div>
    </>
  );
}
