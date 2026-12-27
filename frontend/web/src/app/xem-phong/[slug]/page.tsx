import { Suspense } from "react";
import { DoorOpen, MapPin, Phone } from "lucide-react";
import { formatVND } from "@smarthost/shared";
import { VividCanvas } from "@/components/layout/app-canvas";
import { Logo } from "@/components/layout/logo";
import { RoomGallery } from "@/components/public/room-gallery";
import { ViewingForm } from "@/components/public/viewing-form";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/ui/states";
import { isDemoMode } from "@/lib/env";
import { roomPhotoUrls } from "@/lib/server/room-photos";
import { cn } from "@/lib/utils";
import { publicListing } from "@/lib/vacancy";

// shared by the landlord directly; the page carries a phone number, so search engines stay out
export const metadata = { title: "Phòng trống cho thuê", robots: { index: false } };

export default function VacancyPage({ params }: { params: Promise<{ slug: string }> }) {
  return (
    <div className="relative isolate min-h-dvh">
      <VividCanvas />
      <Suspense fallback={<main className="mx-auto max-w-3xl px-4 py-10"><Skeleton className="h-96 rounded-3xl" /></main>}>
        <Listing params={params} />
      </Suspense>
    </div>
  );
}

async function Listing({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const l = await publicListing(slug);
  if (!l) {
    return (
      <main id="main" className="mx-auto max-w-md px-4 py-16">
        <Logo />
        <Card className="mt-8 p-6">
          <h1 className="font-display text-[26px] font-extrabold text-primary">Link này không còn mở</h1>
          <p className="mt-2 text-[15px] text-muted-foreground-subtle">Chủ nhà có thể đã cho thuê hết phòng hoặc đổi link. Hỏi lại người đã gửi link cho bạn.</p>
        </Card>
      </main>
    );
  }
  const photoUrls = await roomPhotoUrls(l.rooms.flatMap((r) => r.photos ?? []));
  const photosOf = (paths: string[] | undefined) => (paths ?? []).flatMap((p) => photoUrls[p] ?? []);
  return (
    <main id="main" className="mx-auto max-w-3xl px-4 py-8 sm:py-12">
      <Logo />
      {isDemoMode() ? <p className="mt-4 rounded-xl bg-warning-soft px-3 py-2 text-[15px] font-semibold text-warning-strong">Dữ liệu mẫu: trang xem thử, không phải phòng thật.</p> : null}
      <h1 className="mt-6 font-display text-[32px] font-extrabold leading-tight tracking-tight text-primary sm:text-[40px]">{l.name}</h1>
      <p className="mt-2 flex items-start gap-1.5 text-[16px] text-muted-foreground-subtle">
        <MapPin className="mt-1 size-4 shrink-0" aria-hidden /> {[l.address, l.ward, l.district, l.province].filter(Boolean).join(", ")}
      </p>
      {l.intro ? <p className="mt-4 max-w-prose whitespace-pre-line text-[17px]">{l.intro}</p> : null}
      <a href={`tel:${l.phone}`} className={cn(buttonVariants({ variant: "outline" }), "mt-5")}>
        <Phone aria-hidden /> Gọi {l.phone}
      </a>

      <h2 className="mt-10 font-display text-[22px] font-bold text-primary">{l.rooms.length ? `${l.rooms.length} phòng đang trống` : "Phòng trống"}</h2>
      {l.rooms.length === 0 ? (
        <Card className="mt-4">
          <EmptyState icon={DoorOpen} title="Hiện đã kín phòng" description="Gọi cho chủ nhà để hỏi phòng sắp trống." />
        </Card>
      ) : (
        <>
          <Card className="mt-4 px-5">
            <ul className="divide-y divide-border">
              {l.rooms.map((r) => (
                <li key={r.id} className="grid gap-x-6 gap-y-1 py-4 sm:grid-cols-[1fr_auto]">
                  <div>
                    <h3 className="text-[18px] font-bold">Phòng {r.code}</h3>
                    <p className="text-[15px] text-muted-foreground-subtle">
                      {[r.building, r.area ? `${r.area} m²` : null, `tối đa ${r.maxOccupants} người`].filter(Boolean).join(", ")}
                    </p>
                    {r.amenities.length ? <p className="text-[15px]">Có {r.amenities.join(", ").toLowerCase()}</p> : null}
                  </div>
                  <div className="sm:text-right">
                    <p className="text-[19px] font-bold tabular-nums text-brand-strong">{formatVND(r.rent)}/tháng</p>
                    <p className="text-[15px] tabular-nums text-muted-foreground-subtle">Cọc {formatVND(r.deposit)}</p>
                  </div>
                  {photosOf(r.photos).length ? (
                    <div className="mt-2 min-w-0 sm:col-span-2">
                      <RoomGallery code={r.code} urls={photosOf(r.photos)} />
                    </div>
                  ) : null}
                </li>
              ))}
            </ul>
          </Card>
          <Card className="mt-8 p-5 sm:p-6">
            <h2 className="font-display text-[22px] font-bold text-primary">Hẹn xem phòng</h2>
            <p className="mb-5 mt-1 text-[15px] text-muted-foreground-subtle">Chủ nhà sẽ gọi lại để chốt giờ.</p>
            <ViewingForm slug={slug} rooms={l.rooms.map((r) => ({ id: r.id, label: `Phòng ${r.code}, ${formatVND(r.rent)}/tháng` }))} />
          </Card>
        </>
      )}
    </main>
  );
}
