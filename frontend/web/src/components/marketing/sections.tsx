import * as React from "react";
import Link from "next/link";
import { CircleCheck, Gauge, Phone, QrCode, ReceiptText, Wallet, Wrench, Mail } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { IconTile, type TileTone } from "@/components/ui/icon-tile";
import { VerifiedBadge } from "@/components/ui/seal";
import { Logo } from "@/components/layout/logo";
import { cn } from "@/lib/utils";
import { FaqAccordion } from "./faq-accordion";
import { HeroGlow, HeroParallax } from "./hero-motion";
import { Reveal } from "./reveal";
import { MiniRoomMap, OccupancyBuilding } from "./room-showcase";

const SHEET = "mx-auto max-w-[1200px] px-4 sm:px-6 lg:px-8";

export function MarketingHeader() {
  return (
    <header className="sticky top-0 z-30 border-b border-border bg-surface">
      <div className={`${SHEET} flex h-16 items-center gap-2 sm:gap-8`}>
        {/* the mark draws itself once on arrival (≈1.2 s); reduced motion shows it static */}
        <Logo variant="draw" />
        <nav aria-label="Trang giới thiệu" className="hidden flex-1 items-center gap-1 md:flex">
          {[["#tinh-nang", "Tính năng"], ["#bang-gia", "Bảng giá"], ["#hoi-dap", "Hỏi đáp"]].map(([href, label]) => (
            <a key={href} href={href} className="rounded-lg px-3 py-2.5 text-[15px] font-medium text-muted-foreground-subtle transition-colors hover:bg-surface-muted hover:text-foreground">
              {label}
            </a>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-0.5 sm:gap-2">
          <Link href="/login" className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "h-11 px-2 min-[400px]:px-3")}>Đăng nhập</Link>
          <Link href="/register" className={cn(buttonVariants({ size: "sm" }), "h-11 px-2.5 min-[400px]:px-3")}>
            {/* ≤ 400px: shorter label so the header fits 360px screens (QA BUG-002) */}
            <span className="hidden min-[400px]:inline">Dùng miễn phí</span>
            <span className="min-[400px]:hidden">Đăng ký</span>
          </Link>
        </div>
      </div>
    </header>
  );
}

/** Static preview of the owner home, built from the real UI pieces. Illustrative sample data, labelled as such. */
function ProductPreview() {
  const tiles: Array<[string, string, typeof Gauge, TileTone]> = [
    ["Ghi điện nước", "Còn 2 phòng", Gauge, "amber"],
    ["Hóa đơn", "Tháng 12", ReceiptText, "blue"],
    ["Thu tiền", "3 chưa đóng", Wallet, "green"],
    ["Sửa chữa", "2 việc", Wrench, "red"],
  ];
  const unpaid: Array<[string, string, string, boolean]> = [
    ["A203", "Vũ Thu Mai", "3.250.000 ₫", true],
    ["B105", "Đỗ Tuấn", "2.900.000 ₫", false],
  ];
  return (
    <figure aria-label="Minh họa trang chủ của chủ nhà, dữ liệu mẫu" className="rounded-2xl border border-border bg-background p-3 shadow-card sm:p-4">
      <div className="flex items-baseline justify-between px-1 pb-3">
        <span className="text-lg font-semibold">Chào Khoa</span>
        <span className="text-[13px] text-muted-foreground-subtle">Tháng 12/2026 · 21/24 phòng</span>
      </div>
      <div className="grid grid-cols-4 gap-2">
        {tiles.map(([label, note, icon, tone]) => (
          <div key={label} className="flex flex-col items-center gap-1.5 rounded-xl border border-border bg-surface px-1 py-3 text-center">
            <IconTile icon={icon} tone={tone} />
            <span className="text-[13px] font-semibold leading-tight">{label}</span>
            <span className="text-[13px] leading-tight text-muted-foreground">{note}</span>
          </div>
        ))}
      </div>
      <div className="mt-2.5 rounded-xl border border-border bg-surface px-4 py-3">
        <p className="flex items-center gap-2 text-[15px] font-semibold">
          Chưa đóng tiền <span className="rounded-full bg-danger-soft px-2 py-0.5 text-[13px] font-semibold text-danger-strong">3</span>
        </p>
        <ul className="mt-1 divide-y divide-border">
          {unpaid.map(([room, name, amount, late]) => (
            <li key={room} className="flex items-center gap-3 py-2.5">
              <span className="inline-flex h-10 min-w-12 items-center justify-center rounded-lg bg-primary-soft px-2 text-sm font-bold text-primary">{room}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[15px] font-semibold">{name}</span>
                <span className={cn("block text-[13px]", late ? "font-medium text-danger-strong" : "text-muted-foreground")}>{late ? "Quá hạn 2 ngày" : "Chưa đến hạn"}</span>
              </span>
              <span className="whitespace-nowrap text-[15px] font-semibold tabular-nums">{amount}</span>
            </li>
          ))}
        </ul>
      </div>
      <div className="mt-2.5 flex flex-wrap items-center gap-3 rounded-xl border border-border bg-surface px-4 py-3">
        <span className="inline-flex h-10 min-w-12 items-center justify-center rounded-lg bg-success-soft px-2 text-sm font-bold text-success-strong">A101</span>
        <span className="min-w-0 flex-1 text-[15px] font-semibold tabular-nums text-success-strong">+3.788.800 ₫</span>
        <VerifiedBadge label="Minh họa: đã khớp ngân hàng lúc 09:42">Đã khớp ngân hàng · 09:42</VerifiedBadge>
      </div>
      <figcaption className="px-1 pt-2.5 text-[13px] text-muted-foreground">Minh họa · dữ liệu mẫu</figcaption>
    </figure>
  );
}

/** Headline lines, revealed one after another from behind a mask (styles/marketing.css `.hero-line`). */
const HEADLINE = ["Quản lý nhà trọ", "ngay trên điện thoại"] as const;

export function Hero({ id }: { id?: string }) {
  return (
    <section id={id} className="relative isolate overflow-hidden border-b border-border bg-surface">
      <HeroGlow />
      <div className={`${SHEET} grid items-center gap-10 py-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] lg:gap-14 lg:py-20`}>
        <div>
          <h1 className="text-[36px] font-semibold leading-tight text-foreground sm:text-[44px]">
            {HEADLINE.map((line, i) => (
              <React.Fragment key={line}>
                {i > 0 ? " " : null}
                <span className="hero-line">
                  <span className="hero-line-inner" style={{ "--line": i } as React.CSSProperties}>
                    {line}
                  </span>
                </span>
              </React.Fragment>
            ))}
          </h1>
          <p className="mt-4 max-w-lg text-lg text-muted-foreground-subtle">Ghi điện nước, gửi hóa đơn, khách quét QR trả tiền.</p>
          <div className="mt-7 flex flex-wrap gap-3">
            <Link href="/register" className={buttonVariants({ size: "xl" })}>Dùng miễn phí</Link>
            <Link href="/login" className={buttonVariants({ size: "xl", variant: "secondary" })}>Xem bản demo</Link>
          </div>
          <p className="mt-4 flex items-center gap-2 text-[15px] text-muted-foreground-subtle">
            <CircleCheck className="size-4 shrink-0 text-success-strong" aria-hidden />
            Miễn phí tới 10 phòng, không cần thẻ.
          </p>
        </div>
        <HeroParallax>
          <ProductPreview />
        </HeroParallax>
      </div>
    </section>
  );
}

const benefits: Array<[string, string, typeof Gauge, TileTone]> = [
  ["Ghi số là ra hóa đơn", "Nhập chỉ số mới, tiền điện nước tự tính.", Gauge, "amber"],
  ["Khách quét QR trả tiền", "Mỗi hóa đơn có mã QR đúng số tiền.", QrCode, "blue"],
  ["Biết ngay ai đã đóng", "Tiền về là hóa đơn tự chuyển đã thu (gói Chuyên nghiệp).", Wallet, "green"],
  ["Khách báo hỏng trên app", "Ảnh, mô tả, tiến độ ở một chỗ.", Wrench, "red"],
];

export function Benefits() {
  return (
    <section id="tinh-nang" className={`${SHEET} py-14 lg:py-20`}>
      <Reveal>
        <h2 className="text-[28px] font-semibold text-foreground sm:text-[32px]">Việc hằng tháng, gọn hơn</h2>
      </Reveal>
      <Reveal as="ul" group className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {benefits.map(([title, text, icon, tone]) => (
          <li key={title} className="rounded-2xl border border-border bg-surface p-5 shadow-card">
            <IconTile icon={icon} tone={tone} size="lg" />
            <h3 className="mt-4 text-lg font-semibold text-foreground">{title}</h3>
            <p className="mt-1 text-[15px] text-muted-foreground-subtle">{text}</p>
          </li>
        ))}
      </Reveal>
    </section>
  );
}

/**
 * The owner's real "Sơ đồ phòng" explained with two illustrations (both labelled "Minh họa"):
 * a building that fills up as you scroll, and a few tiles you can tap to see the three states.
 */
export function RoomMapShowcase() {
  return (
    <section id="so-do-phong" className="border-t border-border bg-surface">
      <div className={`${SHEET} py-14 lg:py-20`}>
        <Reveal>
          <h2 className="text-[28px] font-semibold text-foreground sm:text-[32px]">Sơ đồ phòng, nhìn là biết</h2>
          <p className="mt-2 max-w-xl text-lg text-muted-foreground-subtle">Phòng trống, đang thuê hay còn nợ — mỗi màu kèm chữ.</p>
        </Reveal>
        <div className="mt-8 grid items-center gap-10 lg:grid-cols-2 lg:gap-14">
          <OccupancyBuilding />
          <Reveal className="rounded-2xl border border-border bg-background p-4 shadow-card sm:p-5">
            <p className="mb-3 text-[15px] font-semibold text-foreground">Bấm vào phòng để đổi trạng thái</p>
            <MiniRoomMap />
            <p className="mt-3 text-[13px] text-muted-foreground">Minh họa · bấm thử</p>
          </Reveal>
        </div>
      </div>
    </section>
  );
}

const faqs = [
  ["Có thu phí trên mỗi giao dịch không?", "Không. Tiền khách chuyển thẳng vào tài khoản của bạn."],
  ["Hóa đơn được xác nhận đã trả thế nào?", "Khi ngân hàng (qua SePay) báo có tiền đúng mã thanh toán. Ảnh chụp chuyển khoản không được tính."],
  ["Khách trả thiếu thì sao?", "Hóa đơn chuyển “Thanh toán một phần”, mã QR sau chỉ còn số tiền còn lại."],
  ["Thông tin CCCD có an toàn không?", "Chỉ lưu 4 số cuối và mã băm một chiều, khi khách đã đồng ý."],
  ["Cho nhân viên cùng quản lý được không?", "Được, từ gói Chuyên nghiệp. Mỗi người chỉ thấy khu trọ được giao."],
] as const;

export function Faq() {
  return (
    <section id="hoi-dap" className="border-t border-border bg-surface">
      <div className={`${SHEET} py-14 lg:py-20`}>
        <h2 className="text-[28px] font-semibold text-foreground sm:text-[32px]">Hỏi đáp</h2>
        <FaqAccordion items={faqs} />
      </div>
    </section>
  );
}

export function Contact() {
  const email = process.env.NEXT_PUBLIC_CONTACT_EMAIL;
  const phone = process.env.NEXT_PUBLIC_CONTACT_PHONE;
  return (
    <section id="lien-he" className={`${SHEET} py-14 lg:py-16`}>
      <div className="flex flex-col gap-6 rounded-2xl border border-border bg-surface p-6 shadow-card md:flex-row md:items-center md:justify-between sm:p-8">
        <div>
          <h2 className="text-2xl font-semibold text-foreground">Dùng thử miễn phí</h2>
          {email || phone ? (
            <ul className="mt-3 flex flex-wrap gap-x-6 gap-y-2 text-base">
              {phone ? (
                <li className="flex items-center gap-2">
                  <IconTile icon={Phone} tone="green" size="sm" />
                  <a href={`tel:${phone}`} className="font-semibold tabular-nums hover:underline">{phone}</a>
                </li>
              ) : null}
              {email ? (
                <li className="flex items-center gap-2">
                  <IconTile icon={Mail} tone="blue" size="sm" />
                  <a href={`mailto:${email}`} className="font-semibold hover:underline">{email}</a>
                </li>
              ) : null}
            </ul>
          ) : (
            <p className="mt-1 text-base text-muted-foreground-subtle">Tạo tài khoản trong 1 phút.</p>
          )}
        </div>
        <div className="flex flex-wrap gap-3">
          <Link href="/register" className={buttonVariants({ size: "lg" })}>Tạo tài khoản</Link>
          <Link href="/login" className={buttonVariants({ size: "lg", variant: "secondary" })}>Đăng nhập</Link>
        </div>
      </div>
    </section>
  );
}

export function MarketingFooter() {
  return (
    <footer className="border-t border-border bg-surface">
      <div className={`${SHEET} flex flex-col gap-3 py-8 sm:flex-row sm:items-center sm:justify-between`}>
        <Logo />
        <p className="text-[15px] text-muted-foreground-subtle">Homi · Quản lý nhà trọ</p>
      </div>
    </footer>
  );
}
