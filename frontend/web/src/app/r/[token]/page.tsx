import { createHash } from "node:crypto";
import Link from "next/link";
import { Suspense } from "react";
import { ArrowRight, CircleCheck, Lock, ReceiptText, TriangleAlert, Wrench } from "lucide-react";
import { MAINTENANCE_CATEGORIES, type MaintenanceCategory } from "@smarthost/types";
import { MAINTENANCE_CATEGORY_LABEL } from "@smarthost/shared";
import { buttonVariants } from "@/components/ui/button";
import { HeroChip } from "@/components/ui/hero-card";
import { ErrorIllustration } from "@/components/ui/illustrations";
import { Logo } from "@/components/layout/logo";
import { CategoryTile } from "@/components/portal/category-tile";
import { cn } from "@/lib/utils";
import { VividCanvas } from "@/components/layout/app-canvas";
import { isDemoMode } from "@/lib/env";
import { logger } from "@/lib/observability/logger";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const metadata = { title: "Mã QR phòng", robots: { index: false } };

/**
 * Landing for printed room QR codes (/r/<opaque token>). The token is random and only its hash is stored
 * (room_qr_codes.token_hash); this page never reveals room data to anonymous visitors — the user signs in
 * and the portal shows their own room under RLS. Every action below therefore goes through /login?next=/portal/….
 */
export default function RoomQrPage({ params }: { params: Promise<{ token: string }> }) {
  return (
    <div className="relative isolate min-h-dvh">
      <VividCanvas />
      <Suspense>
        <TokenBody params={params} />
      </Suspense>
    </div>
  );
}

const loginTo = (path: string) => `/login?next=${encodeURIComponent(path)}`;

/**
 * Is this code one the landlord created and has not revoked? Unknown (demo, older database, outage) counts as yes: the
 * page shows no room data, so a real renter must not be turned away by our own failure.
 */
async function codeInUse(token: string): Promise<boolean> {
  if (isDemoMode()) return true;
  const supabase = await createSupabaseServerClient();
  if (!supabase) return true;
  const { data, error } = await supabase.rpc("room_qr_is_valid", { p_token_hash: createHash("sha256").update(token).digest("hex") });
  if (error) {
    logger.warn("room_qr.check_unavailable", { reason: error.code ?? "error" });
    return true;
  }
  return data === true;
}

async function TokenBody({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  // "mau-demo" is the sample card of demo mode
  const valid = (isDemoMode() && token === "mau-demo") || (/^[A-Za-z0-9_-]{16,64}$/.test(token) && (await codeInUse(token)));
  if (!valid) {
    return (
      <main id="main" className="flex min-h-dvh flex-col items-center justify-center px-4 py-12 text-center">
        <Logo />
        <div className="mt-8 w-full max-w-md rounded-3xl border border-border bg-surface px-6 py-9 shadow-lift">
          <ErrorIllustration className="mx-auto h-28 w-auto" />
          <p className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-danger-soft px-3 py-1 text-[13px] font-bold text-danger-strong">
            <TriangleAlert className="size-4" aria-hidden /> Mã không dùng được
          </p>
          <h1 className="mt-3 font-display text-[26px] font-extrabold tracking-tight text-primary">Mã QR không hợp lệ</h1>
          <p className="mt-2 text-[15px] text-muted-foreground-subtle">Mã có thể đã bị hủy, bị đổi hoặc in thiếu. Liên hệ chủ nhà để nhận mã mới, hoặc đăng nhập để vào thẳng phòng của bạn.</p>
          <Link href={loginTo("/portal")} className={cn(buttonVariants({ size: "lg" }), "mt-6 w-full")}>Đăng nhập</Link>
        </div>
      </main>
    );
  }

  return (
    <>
      <header className="surface-hero rounded-b-[32px] px-4 pb-24 pt-5">
        <div className="mx-auto flex max-w-lg items-center justify-between gap-3">
          <Logo inverted />
          <HeroChip>Mã QR phòng</HeroChip>
        </div>
        <div className="mx-auto mt-8 flex max-w-lg items-center gap-4">
          <span className="grid size-16 shrink-0 animate-pop-in place-items-center rounded-2xl bg-hero-foreground text-brand-strong shadow-pop">
            <CircleCheck className="size-9" aria-hidden />
          </span>
          <div>
            <h1 className="font-display text-[28px] font-extrabold leading-tight tracking-tight text-hero-foreground">Đã quét mã phòng</h1>
            <p className="mt-1 text-[15px] text-hero-muted">Bạn muốn làm gì?</p>
          </div>
        </div>
      </header>

      <main id="main" className="relative z-10 mx-auto -mt-16 max-w-lg px-4 pb-14">
        <div className="rounded-3xl border border-border bg-surface p-5 shadow-lift sm:p-6">
          <Link
            href={loginTo("/portal/maintenance")}
            className="motion-press motion-lift group flex min-h-20 items-center gap-4 rounded-2xl bg-coral-strong px-5 py-4 text-on-strong shadow-card"
          >
            <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-on-strong/15 ring-1 ring-inset ring-on-strong/25">
              <Wrench className="size-6" aria-hidden />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block font-display text-xl font-extrabold">Báo hỏng ngay</span>
              <span className="block text-[15px] opacity-90">Kèm ảnh, chủ nhà nhận được liền</span>
            </span>
            <ArrowRight className="size-6 shrink-0 transition-transform group-hover:translate-x-1" aria-hidden />
          </Link>

          <ul className="mt-4 grid grid-cols-3 gap-2" aria-label="Báo hỏng theo loại">
            {(MAINTENANCE_CATEGORIES as readonly MaintenanceCategory[]).map((c) => (
              <li key={c}>
                <Link
                  href={loginTo("/portal/maintenance")}
                  className="motion-press flex min-h-24 flex-col items-center justify-center gap-2 rounded-2xl border border-border bg-surface px-1 text-center text-[13px] font-semibold hover:border-border-strong hover:shadow-card"
                >
                  <CategoryTile category={c} />
                  {MAINTENANCE_CATEGORY_LABEL[c]}
                </Link>
              </li>
            ))}
          </ul>

          <div className="mt-5 grid gap-2.5">
            <Link href={loginTo("/portal/invoices")} className={buttonVariants({ size: "xl" })}>
              <ReceiptText className="size-5!" aria-hidden /> Xem hóa đơn và trả tiền
            </Link>
            <Link href="/register?as=TENANT&next=/invitations" className={buttonVariants({ variant: "secondary", size: "lg" })}>Tạo tài khoản người thuê</Link>
          </div>
        </div>

        <p className="mt-4 flex items-start gap-2 px-1 text-[13px] text-muted-foreground-subtle">
          <Lock className="mt-0.5 size-4 shrink-0" aria-hidden />
          Thông tin phòng và hóa đơn chỉ hiện sau khi đăng nhập, và chỉ với người đang thuê phòng này.
        </p>
      </main>
    </>
  );
}
