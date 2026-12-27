import { headers } from "next/headers";
import Link from "next/link";
import { CalendarClock, ChevronRight, DoorOpen, ExternalLink, Phone, TriangleAlert } from "lucide-react";
import { mutations } from "@smarthost/api-client";
import { can, formatDateTime, VIEWING_STATUS } from "@smarthost/shared";
import { RoomPhotosDialog } from "@/components/owner/room-photos-dialog";
import { ListingDialog, ViewingStatusButtons } from "@/components/owner/vacancy-controls";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { CopyValue } from "@/components/ui/copy-value";
import { IconTile } from "@/components/ui/icon-tile";
import { PageHeader } from "@/components/ui/page-header";
import { EmptyState } from "@/components/ui/states";
import { isDemoMode, serverEnv } from "@/lib/env";
import { ownerContext } from "@/lib/page";
import { siteOrigin } from "@/lib/server/origin";
import { roomPhotoUrls } from "@/lib/server/room-photos";
import { urlQrDataUrl } from "@/lib/server/qr";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { DEMO_SLUG } from "@/lib/vacancy";

export const metadata = { title: "Cho thuê phòng trống" };

async function loadVacancy(ownerId: string) {
  if (isDemoMode()) return { listings: [], requests: [] };
  const supabase = await createSupabaseServerClient();
  const r = supabase ? await mutations.listVacancy(supabase, ownerId) : null;
  if (!r?.ok) throw new Error("vacancy data unavailable");
  return r.data;
}

export default async function VacancyAdminPage() {
  const { ds, ownerId, user } = await ownerContext("property.manage");
  const [properties, rooms, data] = await Promise.all([ds.listProperties(ownerId), ds.listRooms(ownerId), loadVacancy(ownerId)]);
  const origin = siteOrigin(serverEnv().SITE_URL, await headers());
  const active = properties.filter((p) => p.status === "active");
  const codeOf = new Map(rooms.map((r) => [r.id, r.code]));
  // undefined = the database does not have the photo column yet
  const photosReady = can(user.roles, "room.manage") && (isDemoMode() || rooms.some((r) => r.photo_paths !== undefined));
  const photoUrls = photosReady ? await roomPhotoUrls(rooms.filter((r) => r.status === "vacant").flatMap((r) => r.photo_paths ?? [])) : {};
  const cards = await Promise.all(
    active.map(async (p) => {
      const listing = data?.listings.find((l) => l.property_id === p.id);
      const url = listing?.is_active ? `${origin}/xem-phong/${listing.slug}` : null;
      return { p, listing, url, qr: url ? await urlQrDataUrl(url) : null, vacant: rooms.filter((r) => r.property_id === p.id && r.status === "vacant") };
    }),
  );
  const demoLink = (
    <Link href={`/xem-phong/${DEMO_SLUG}`} className={buttonVariants({ variant: "secondary" })}>
      <ExternalLink aria-hidden /> Xem trang mẫu
    </Link>
  );
  return (
    <>
      <PageHeader title="Cho thuê phòng trống" description="Gửi link cho người tìm phòng. Phòng nào có khách thuê sẽ tự ẩn khỏi link." actions={isDemoMode() ? demoLink : undefined} />
      {data === null ? (
        <p role="note" className="mb-5 flex items-start gap-2 rounded-2xl bg-warning-soft p-4 text-[15px] text-warning-strong">
          <TriangleAlert className="mt-0.5 size-5 shrink-0" aria-hidden /> Cơ sở dữ liệu chưa có bản cập nhật cho tính năng này, nên chưa mở link được.
        </p>
      ) : null}
      {active.length === 0 ? (
        <Card>
          <EmptyState icon={DoorOpen} title="Chưa có khu trọ" description="Thêm khu trọ và phòng trước khi mở link." />
        </Card>
      ) : (
        <ul className="space-y-4">
          {cards.map(({ p, listing, url, qr, vacant }) => (
            <li key={p.id}>
              <Card className="flex flex-wrap items-start gap-5 p-5">
                <div className="min-w-0 flex-1 basis-72">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-display text-[20px] font-bold text-primary">{p.name}</h2>
                    <Badge tone={url ? "success" : "neutral"}>{url ? "Link đang mở" : "Link đang tắt"}</Badge>
                  </div>
                  <p className="mt-1 text-[15px] text-muted-foreground-subtle">{vacant.length ? `${vacant.length} phòng đang trống` : "Đang kín phòng"}</p>
                  {url ? <CopyValue value={url} label={`link ${p.name}`} className="mt-3 max-w-full" valueClassName="min-w-0 text-[15px] [overflow-wrap:anywhere]" /> : null}
                  <div className="mt-4 flex flex-wrap gap-2">
                    <ListingDialog
                      exists={!!listing}
                      listing={{ propertyId: p.id, name: p.name, active: listing?.is_active ?? false, phone: listing?.contact_phone ?? "", intro: listing?.intro ?? "" }}
                    />
                    {url ? (
                      <a href={url} target="_blank" rel="noreferrer" className={buttonVariants({ variant: "ghost" })}>
                        <ExternalLink aria-hidden /> Xem như khách
                      </a>
                    ) : null}
                  </div>
                </div>
                {/* eslint-disable-next-line @next/next/no-img-element -- data URL */}
                {qr ? <img src={qr} alt={`Mã QR mở link phòng trống ${p.name}`} width={128} height={128} className="rounded-xl" /> : null}
                {photosReady && vacant.length ? (
                  <details className="group basis-full border-t border-border pt-3">
                    <summary className="flex min-h-11 cursor-pointer items-center gap-2 text-[15px] font-semibold text-secondary-hover">
                      <ChevronRight className="size-4 transition-transform group-open:rotate-90" aria-hidden />
                      Ảnh phòng trống ({vacant.filter((r) => r.photo_paths?.length).length}/{vacant.length} phòng có ảnh)
                    </summary>
                    <ul className="divide-y divide-border">
                      {vacant.map((r) => (
                        <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 py-2">
                          <span className="text-[15px]">
                            <strong className="font-semibold">Phòng {r.code}</strong>, {r.buildingName}
                          </span>
                          <RoomPhotosDialog size="sm" room={{ ownerId, roomId: r.id, code: r.code, photos: (r.photo_paths ?? []).map((path) => ({ path, url: photoUrls[path] })) }} />
                        </li>
                      ))}
                    </ul>
                  </details>
                ) : null}
              </Card>
            </li>
          ))}
        </ul>
      )}

      <Card className="mt-6">
        <CardHeader>
          <CardTitle>
            <IconTile icon={CalendarClock} tone="sky" size="sm" /> Khách hẹn xem phòng
          </CardTitle>
        </CardHeader>
        {data?.requests.length ? (
          <ul className="divide-y divide-border px-5 pb-3">
            {data.requests.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-x-6 gap-y-2 py-4">
                <div className="min-w-0 flex-1 basis-60">
                  <p className="font-semibold">
                    {r.visitor_name}, phòng {codeOf.get(r.room_id) ?? "đã xóa"}
                  </p>
                  <p className="text-[15px] text-muted-foreground-subtle">Muốn xem lúc {formatDateTime(r.preferred_at)}</p>
                  {r.note ? <p className="mt-1 text-[15px] [overflow-wrap:anywhere]">{r.note}</p> : null}
                </div>
                <StatusBadge status={r.status} map={VIEWING_STATUS} />
                <a href={`tel:${r.visitor_phone}`} className={buttonVariants({ variant: "outline", size: "sm" })}>
                  <Phone aria-hidden /> {r.visitor_phone}
                </a>
                <ViewingStatusButtons id={r.id} status={r.status} visitor={r.visitor_name} />
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState compact icon={CalendarClock} title="Chưa có lịch hẹn" description="Khi khách gửi lịch qua link, bạn sẽ thấy ở đây và nhận thông báo." />
        )}
        <p className="px-5 pb-4 text-[13px] text-muted-foreground-subtle">Tên và số điện thoại của khách hẹn được xóa sau 180 ngày.</p>
      </Card>
    </>
  );
}
