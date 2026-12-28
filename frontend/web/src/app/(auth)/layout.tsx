import { BadgeCheck, Gauge, QrCode, Wrench } from "lucide-react";
import { Logo } from "@/components/layout/logo";
import { HeroChip } from "@/components/ui/hero-card";
import { VividCanvas } from "@/components/layout/app-canvas";

const POINTS = [
  [Gauge, "Ghi điện nước, hóa đơn tự tính"],
  [QrCode, "Khách quét VietQR đúng số tiền"],
  [BadgeCheck, "Tiền về là tự khớp, không dò sao kê"],
  [Wrench, "Báo hỏng và theo dõi sửa chữa"],
] as const;

/**
 * Auth frame: on desktop a floating deep-teal brand panel (inset, so the page canvas shows around it) sits beside the form; on phones only the form card shows.
 * The layout persists across login ⇄ register ⇄ forgot-password, so the logo draws once per visit.
 */
export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative isolate min-h-dvh lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <VividCanvas />
      <aside className="surface-hero sticky top-4 m-4 hidden h-[calc(100dvh-2rem)] flex-col justify-between rounded-[28px] p-10 lg:flex xl:p-14" aria-label="Giới thiệu Homi">
        <Logo inverted className="w-fit" />
        <div className="max-w-md">
          <HeroChip>Quản lý nhà trọ</HeroChip>
          <p className="mt-5 font-display text-[40px] font-extrabold leading-[1.1] tracking-tight text-hero-foreground">Khu trọ gọn gàng, tiền về đúng hạn.</p>
          <ul className="mt-8 space-y-3">
            {POINTS.map(([Icon, text]) => (
              <li key={text} className="flex items-center gap-3 text-[17px] text-hero-foreground">
                <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-hero-foreground/15 ring-1 ring-inset ring-hero-foreground/20">
                  <Icon className="size-5" aria-hidden />
                </span>
                {text}
              </li>
            ))}
          </ul>
        </div>
        <p className="text-[13px] text-hero-muted">Dùng ngay trên trình duyệt điện thoại và máy tính, chung một tài khoản.</p>
      </aside>
      {/* desktop: the card's top edge lines up with the brand panel's (both 1rem from the top) and the login card fits a 900px-tall screen */}
      <div className="flex min-h-dvh flex-col items-center px-4 py-8 sm:py-12 lg:py-4">
        <Logo variant="draw" className="mb-6 lg:hidden" />
        <main id="main" className="w-full max-w-[31rem] animate-fade-up surface-card rounded-3xl px-5 py-7 shadow-lift sm:px-8 sm:py-9 lg:py-5">
          {children}
        </main>
      </div>
    </div>
  );
}
