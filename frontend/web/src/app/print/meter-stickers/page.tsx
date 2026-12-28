import { Suspense } from "react";
import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { ArrowLeft, Droplets, TriangleAlert, Zap } from "lucide-react";
import { can } from "@smarthost/shared";
import type { UtilityType } from "@smarthost/types";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Logo } from "@/components/layout/logo";
import { PrintButton } from "@/components/owner/print-button";
import { getSessionUser } from "@/lib/auth/session";
import { getDataSource } from "@/lib/data";
import { serverEnv } from "@/lib/env";
import { siteOrigin } from "@/lib/server/origin";
import { sp } from "@/lib/page";
import { urlQrDataUrl } from "@/lib/server/qr";
import { cn } from "@/lib/utils";

export const metadata = { title: "In tem QR đồng hồ", robots: { index: false } };

type Search = Promise<Record<string, string | string[] | undefined>>;

/**
 * A4 sheet of meter stickers: one QR per room × meter, pointing at /dashboard/utilities?scan=<room>&meter=<type>.
 * The QR holds no secret — opening it still needs a signed-in owner/manager/staff of that owner (the page re-checks
 * the room against the session owner), so a lost sticker only reveals a room id.
 */
export default function MeterStickersPage({ searchParams }: { searchParams: Search }) {
  return (
    <main id="main" className="relative z-10 mx-auto min-h-dvh max-w-4xl bg-surface px-6 py-8 text-foreground print:max-w-none print:px-0 print:py-0">
      <Suspense fallback={<Skeleton className="h-[40rem] w-full rounded-2xl" />}>
        <StickerSheet searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

const METERS: Array<{ type: UtilityType; label: string }> = [
  { type: "electricity", label: "Điện" },
  { type: "water", label: "Nước" },
];

async function StickerSheet({ searchParams }: { searchParams: Search }) {
  const params = await searchParams;
  const building = sp(params, "building");
  const buildingId = building && /^[0-9a-f-]{36}$/i.test(building) ? building : undefined;
  const self = `/print/meter-stickers${buildingId ? `?building=${buildingId}` : ""}`;
  const user = await getSessionUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(self)}`);
  if (!user.ownerId || !can(user.roles, "utility.record")) {
    return (
      <div className="rounded-2xl bg-danger-soft p-5 text-danger-strong">
        <p className="flex items-center gap-2 font-semibold">
          <TriangleAlert className="size-5" aria-hidden /> Bạn không có quyền in tem đồng hồ.
        </p>
        <Link href="/dashboard" className={cn(buttonVariants({ variant: "secondary" }), "mt-4")}>
          <ArrowLeft aria-hidden /> Quay lại
        </Link>
      </div>
    );
  }

  const ds = await getDataSource();
  const rooms = (await ds.listRooms(user.ownerId, buildingId ? { buildingId } : undefined)).sort(
    (a, b) => a.buildingName.localeCompare(b.buildingName, "vi") || a.code.localeCompare(b.code, "vi", { numeric: true }),
  );
  const configured = serverEnv().SITE_URL;
  const origin = siteOrigin(configured, await headers());
  const stickers = await Promise.all(
    rooms.flatMap((room) =>
      METERS.map(async (m) => ({
        key: `${room.id}-${m.type}`,
        room,
        meter: m,
        qr: await urlQrDataUrl(`${origin}/dashboard/utilities?scan=${room.id}&meter=${m.type}`),
      })),
    ),
  );

  return (
    <article className="grid gap-6">
      <header className="flex flex-col items-start justify-between gap-4 border-b-2 border-primary pb-4 sm:flex-row print:hidden">
        <div>
          <Logo />
          <h1 className="mt-3 font-display text-[26px] font-extrabold tracking-tight text-primary">Tem QR đồng hồ điện nước</h1>
          <p className="mt-1 max-w-prose text-[14px] text-muted-foreground-subtle">
            Dán mỗi tem cạnh đúng đồng hồ. Khi chốt số, quét tem bằng điện thoại để mở sẵn đúng phòng và loại đồng hồ.
            {rooms.length ? ` ${rooms.length} phòng · ${stickers.length} tem.` : ""}
          </p>
          <p className="mt-1 text-[13px] text-muted-foreground-subtle">
            Tem mở địa chỉ <strong className="break-all text-foreground">{origin}</strong>
            {configured ? "." : " (lấy theo địa chỉ bạn đang mở; đặt SITE_URL để tem luôn trỏ về trang chính thức)."}
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap gap-2">
          <Link href="/dashboard/utilities" className={buttonVariants({ variant: "secondary" })}>
            <ArrowLeft aria-hidden /> Quay lại
          </Link>
          {stickers.length ? <PrintButton /> : null}
        </div>
      </header>
      {stickers.length === 0 ? (
        <p className="rounded-2xl border border-border p-6 text-center text-muted-foreground-subtle">
          Chưa có phòng nào để in tem. Thêm phòng trước, rồi quay lại trang này.
        </p>
      ) : (
        <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 print:grid-cols-3 print:gap-3" aria-label="Tem QR đồng hồ">
          {stickers.map(({ key, room, meter, qr }) => (
            <li key={key} className="flex break-inside-avoid flex-col items-center gap-1 rounded-xl border-2 border-dashed border-border-strong p-3 text-center">
              <p className="flex items-center gap-1.5 font-display text-[20px] font-extrabold leading-tight">
                {meter.type === "electricity" ? <Zap className="size-5" aria-hidden /> : <Droplets className="size-5" aria-hidden />}
                P.{room.code} · {meter.label}
              </p>
              <p className="text-[12px] text-muted-foreground-subtle">{room.buildingName}</p>
              {qr ? (
                // eslint-disable-next-line @next/next/no-img-element -- data: URL, nothing for next/image to optimise
                <img src={qr} alt={`Mã QR ghi số ${meter.label.toLowerCase()} phòng ${room.code}`} className="size-36 bg-white print:size-32" />
              ) : (
                <p className="py-10 text-[12px] text-danger-strong">Không tạo được mã QR</p>
              )}
              <p className="text-[11px] text-muted-foreground-subtle">Quét để ghi chỉ số · Homi</p>
            </li>
          ))}
        </ul>
      )}
    </article>
  );
}
