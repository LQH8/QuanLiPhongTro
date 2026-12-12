import * as React from "react";
import Link from "next/link";
import {
  ArrowRight, BadgeCheck, Bell, Building2, Camera, ChartColumn, CircleCheck, FileSignature, Gauge, IdCard, Landmark, LayoutGrid,
  Lock, Mail, MessageSquare, Phone, QrCode, ReceiptText, ScanLine, ShieldCheck, Smartphone, Sparkles, UserCog, UserRound,
  Wallet, Wrench,
} from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { HeroChip } from "@/components/ui/hero-card";
import { IconTile, type TileTone } from "@/components/ui/icon-tile";
import { Logo } from "@/components/layout/logo";
import { cn } from "@/lib/utils";
import { FaqAccordion } from "./faq-accordion";
import { HeroGlow, HeroParallax } from "./hero-motion";
import { FauxQr, InvoiceMock, MeterMock, PaidMock, ProductPreview, QrMock } from "./mockups";
import { Reveal } from "./reveal";
import { MiniRoomMap, OccupancyBuilding } from "./room-showcase";

export const SHEET = "mx-auto max-w-[1200px] px-4 sm:px-6 lg:px-8";
const H2 = "font-display text-[30px] font-extrabold leading-[1.15] tracking-tight text-primary sm:text-[38px]";
const LEAD = "mt-3 max-w-2xl text-lg text-muted-foreground-subtle";

function Eyebrow({ children, tone = "brand" }: { children: React.ReactNode; tone?: "brand" | "coral" | "info" }) {
  const cls = { brand: "bg-brand-soft text-brand-strong", coral: "bg-coral-soft text-coral-strong", info: "bg-info-soft text-info-strong" }[tone];
  return <p className={cn("mb-3 inline-flex rounded-full px-3 py-1 text-[13px] font-bold", cls)}>{children}</p>;
}

// ───────────────────────── header ─────────────────────────

export function MarketingHeader() {
  const links = [["#tinh-nang", "Tính năng"], ["#phan-he", "Cho ai"], ["#tro-ly", "Trợ lý AI"], ["#bang-gia", "Bảng giá"], ["#hoi-dap", "Hỏi đáp"]];
  return (
    <header className="sticky top-0 z-30 border-b border-border/70 bg-background/85 backdrop-blur">
      <div className={`${SHEET} flex h-16 items-center gap-2 sm:gap-8`}>
        {/* the mark draws itself once on arrival (≈1.2 s); reduced motion shows it static */}
        <Logo variant="draw" />
        <nav aria-label="Trang giới thiệu" className="hidden flex-1 items-center gap-1 md:flex">
          {links.map(([href, label]) => (
            <a key={href} href={href} className="rounded-xl px-3 py-2.5 text-[15px] font-semibold text-muted-foreground-subtle transition-colors hover:bg-surface hover:text-primary hover:shadow-card">
              {label}
            </a>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-0.5 sm:gap-2">
          <Link href="/login" className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "h-11 px-2 min-[400px]:px-3")}>Đăng nhập</Link>
          <Link href="/register" className={cn(buttonVariants({ size: "sm" }), "h-11 px-2.5 min-[400px]:px-4")}>
            {/* ≤ 400px: shorter label so the header fits 360px screens (QA BUG-002) */}
            <span className="hidden min-[400px]:inline">Dùng miễn phí</span>
            <span className="min-[400px]:hidden">Đăng ký</span>
          </Link>
        </div>
      </div>
    </header>
  );
}

// ───────────────────────── hero ─────────────────────────

/** Headline lines, revealed one after another from behind a mask (styles/marketing.css `.hero-line`). */
const HEADLINE = ["Quản lý nhà trọ", "ngay trên điện thoại"] as const;

export function Hero({ id }: { id?: string }) {
  return (
    <section id={id} className={`${SHEET} pt-4 sm:pt-6`}>
      <div className="surface-hero relative rounded-[32px] px-5 py-10 sm:px-10 sm:py-14 lg:px-14 lg:py-16">
        <HeroGlow />
        <div className="grid items-center gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.02fr)] lg:gap-12">
          <div>
            <HeroChip>
              <Sparkles className="size-3.5" aria-hidden /> Có Trợ lý AI và đọc số đồng hồ bằng ảnh
            </HeroChip>
            <h1 className="mt-5 font-display text-[38px] font-extrabold leading-[1.08] tracking-tight text-hero-foreground sm:text-[52px]">
              {HEADLINE.map((line, i) => (
                <React.Fragment key={line}>
                  {i > 0 ? " " : null}
                  <span className="hero-line">
                    <span className={cn("hero-line-inner", i === 1 && "text-hero-muted")} style={{ "--line": i } as React.CSSProperties}>
                      {line}
                    </span>
                  </span>
                </React.Fragment>
              ))}
            </h1>
            <p className="mt-5 max-w-lg text-lg text-hero-muted">
              Ghi điện nước, lập hóa đơn, khách quét VietQR trả tiền. Tiền về tài khoản là hóa đơn tự chuyển <b className="font-semibold text-hero-foreground">Đã thanh toán</b>.
            </p>
            <div className="mt-7 flex flex-wrap gap-3">
              <Link href="/register" className={buttonVariants({ variant: "hero", size: "xl" })}>
                Dùng miễn phí <ArrowRight className="size-5!" aria-hidden />
              </Link>
              <Link
                href="/login"
                className={cn(buttonVariants({ size: "xl", variant: "ghost" }), "text-hero-foreground ring-1 ring-inset ring-hero-foreground/40 hover:bg-hero-foreground/10")}
              >
                Xem bản demo
              </Link>
            </div>
            <ul className="mt-6 flex flex-wrap gap-2" aria-label="Điểm nổi bật">
              {["Miễn phí tới 10 phòng", "VietQR + SePay", "Web và app di động"].map((t) => (
                <li key={t}>
                  <HeroChip>
                    <CircleCheck className="size-3.5" aria-hidden /> {t}
                  </HeroChip>
                </li>
              ))}
            </ul>
          </div>
          <HeroParallax>
            <ProductPreview />
          </HeroParallax>
        </div>
      </div>
    </section>
  );
}

// ───────────────────────── a month in four steps ─────────────────────────

const STEPS: Array<{ n: string; title: string; text: string; tone: TileTone; icon: typeof Gauge; ring: string; visual: React.ReactNode }> = [
  { n: "01", title: "Ghi số điện nước", text: "Chụp đồng hồ, AI gợi ý chỉ số kèm độ tin cậy. Bạn xác nhận rồi mới lưu.", tone: "coral", icon: Camera, ring: "bg-coral-soft", visual: <MeterMock /> },
  { n: "02", title: "Hóa đơn tự tính", text: "Tiền phòng, điện bậc thang, nước, dịch vụ cộng sẵn cho cả tòa trong một lần bấm.", tone: "teal", icon: ReceiptText, ring: "bg-brand-soft", visual: <InvoiceMock /> },
  { n: "03", title: "Khách quét VietQR", text: "Mỗi hóa đơn có mã QR đúng số tiền và nội dung, gửi qua app hoặc in dán phòng.", tone: "sky", icon: QrCode, ring: "bg-info-soft", visual: <QrMock /> },
  { n: "04", title: "Tiền về, tự khớp", text: "SePay báo có tiền đúng mã là hóa đơn chuyển Đã thanh toán. Không cần dò sao kê.", tone: "green", icon: BadgeCheck, ring: "bg-success-soft", visual: <PaidMock /> },
];

export function MonthFlow() {
  return (
    <section id="tinh-nang" className={`${SHEET} py-16 lg:py-24`}>
      <Reveal className="max-w-3xl">
        <Eyebrow>Một tháng của chủ trọ</Eyebrow>
        <h2 className={H2}>Từ ghi số đến tiền về, bốn bước</h2>
        <p className={LEAD}>Việc lặp lại mỗi tháng được nối thành một mạch. Bạn chỉ xác nhận, phần tính toán và đối soát để Homi lo.</p>
      </Reveal>
      <Reveal as="ul" group className="relative mt-10 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {STEPS.map((s) => (
          <li key={s.n} className="motion-lift flex flex-col rounded-3xl border border-border bg-surface p-5 shadow-card">
            <div className="flex items-center justify-between">
              <IconTile icon={s.icon} tone={s.tone} size="lg" />
              <span className="font-display text-[34px] font-extrabold leading-none tracking-tight text-border-strong">{s.n}</span>
            </div>
            <h3 className="mt-4 font-display text-xl font-bold text-foreground">{s.title}</h3>
            <p className="mt-1.5 text-[15px] text-muted-foreground-subtle">{s.text}</p>
            <div className={cn("mt-5 flex-1 rounded-2xl p-3", s.ring)}>{s.visual}</div>
          </li>
        ))}
      </Reveal>
      <p className="mt-3 text-[13px] text-muted-foreground">Minh họa · dữ liệu mẫu</p>
    </section>
  );
}

// ───────────────────────── five subsystems (bento) ─────────────────────────

function FeatureList({ items, cols = 1 }: { items: Array<[typeof Gauge, string]>; cols?: 1 | 2 }) {
  return (
    <ul className={cn("mt-5 grid gap-x-6 gap-y-2.5 text-[15px]", cols === 2 && "sm:grid-cols-2")}>
      {items.map(([Icon, text]) => (
        <li key={text} className="flex items-start gap-2.5">
          <Icon className="mt-0.5 size-[18px] shrink-0 text-brand-strong" aria-hidden />
          <span>{text}</span>
        </li>
      ))}
    </ul>
  );
}

export function Subsystems() {
  return (
    <section id="phan-he" className="border-y border-border bg-surface">
      <div className={`${SHEET} py-16 lg:py-24`}>
        <Reveal className="max-w-3xl">
          <Eyebrow tone="info">Một nền tảng, năm phân hệ</Eyebrow>
          <h2 className={H2}>Mỗi người một màn hình đúng việc của mình</h2>
          <p className={LEAD}>Chủ nhà, quản lý, nhân viên, người thuê và quản trị nền tảng dùng chung một dữ liệu, nhưng mỗi người chỉ thấy phần được phép.</p>
        </Reveal>
        <Reveal group className="mt-10 grid gap-4 lg:grid-cols-6">
          <article className="surface-tint motion-lift rounded-3xl border border-border p-6 shadow-card lg:col-span-4 sm:p-7">
            <div className="flex flex-wrap items-center gap-3">
              <IconTile icon={LayoutGrid} tone="teal" size="lg" />
              <div>
                <h3 className="font-display text-2xl font-bold text-primary">Chủ nhà trên web</h3>
                <p className="text-[15px] text-muted-foreground-subtle">Toàn cảnh khu trọ, mọi nghiệp vụ trong một thanh bên</p>
              </div>
            </div>
            <FeatureList
              cols={2}
              items={[
                [LayoutGrid, "Sơ đồ phòng theo tòa, tầng, có màu và chữ"],
                [Gauge, "Điện nước theo kỳ, chụp ảnh đồng hồ có AI đọc số"],
                [ReceiptText, "Hóa đơn hàng loạt, mã VietQR, hủy có lý do"],
                [Wallet, "Thu tiền: SePay tự khớp, ghép tay, đảo giao dịch"],
                [FileSignature, "Hợp đồng có dòng thời gian, gia hạn, chấm dứt"],
                [IdCard, "Khách thuê: CCCD chỉ lưu 4 số cuối"],
                [Wrench, "Sửa chữa: phân công, theo dõi tiến độ"],
                [ChartColumn, "Báo cáo doanh thu, công nợ, lấp đầy"],
              ]}
            />
          </article>
          <article className="motion-lift rounded-3xl border border-border bg-background p-6 shadow-card lg:col-span-2">
            <IconTile icon={UserCog} tone="navy" size="lg" />
            <h3 className="mt-4 font-display text-xl font-bold text-primary">Quản lý và nhân viên</h3>
            <p className="mt-1 text-[15px] text-muted-foreground-subtle">Mời qua email, giao theo tòa nhà. Mỗi người chỉ thấy tòa được giao.</p>
            <ul className="mt-5 space-y-2" aria-label="Vai trò">
              {([
                ["Chủ nhà", "Toàn quyền", "bg-brand-soft text-brand-strong"],
                ["Quản lý", "Vận hành hằng ngày", "bg-info-soft text-info-strong"],
                ["Nhân viên", "Ghi số, sửa chữa", "bg-warning-soft text-warning-strong"],
              ] as const).map(([role, scope, cls]) => (
                <li key={role} className="flex items-center justify-between gap-2 rounded-xl bg-surface px-3 py-2.5 ring-1 ring-border">
                  <span className={cn("rounded-full px-2.5 py-0.5 text-[13px] font-bold", cls)}>{role}</span>
                  <span className="text-[13px] text-muted-foreground-subtle">{scope}</span>
                </li>
              ))}
            </ul>
          </article>
          <article className="motion-lift rounded-3xl border border-border bg-background p-6 shadow-card lg:col-span-2">
            <IconTile icon={UserRound} tone="green" size="lg" />
            <h3 className="mt-4 font-display text-xl font-bold text-primary">Cổng người thuê</h3>
            <FeatureList
              items={[
                [ReceiptText, "Xem hóa đơn, quét QR trả tiền"],
                [Gauge, "Lịch sử chỉ số điện nước"],
                [Wrench, "Báo hỏng kèm ảnh, theo dõi xử lý"],
                [FileSignature, "Hợp đồng, tiền cọc, ngày hết hạn"],
              ]}
            />
          </article>
          <article className="motion-lift relative overflow-hidden rounded-3xl border border-border bg-background p-6 shadow-card lg:col-span-2">
            <IconTile icon={Smartphone} tone="coral" size="lg" />
            <h3 className="mt-4 font-display text-xl font-bold text-primary">App di động</h3>
            <FeatureList
              items={[
                [ScanLine, "Nút quét giữa thanh tab: QR phòng, đồng hồ"],
                [Wallet, "Trả tiền bằng VietQR, báo đã nhận tức thì"],
                [Bell, "Thông báo đẩy khi có hóa đơn, sắp hạn"],
                [MessageSquare, "Hỏi Trợ lý Homi bằng lời thường"],
              ]}
            />
          </article>
          <article className="motion-lift rounded-3xl border border-border bg-sidebar p-6 text-sidebar-foreground shadow-card lg:col-span-2">
            <span className="grid size-14 place-items-center rounded-2xl bg-sidebar-hover text-sidebar-pill ring-1 ring-inset ring-sidebar-pill/30">
              <ShieldCheck className="size-7" aria-hidden />
            </span>
            <h3 className="mt-4 font-display text-xl font-bold text-sidebar-strong">Quản trị nền tảng</h3>
            <ul className="mt-5 space-y-2.5 text-[15px]">
              {["Xác minh hồ sơ chủ nhà, duyệt hoặc từ chối có lý do", "Gói dịch vụ và giới hạn số phòng", "Giao dịch toàn hệ thống, nhật ký thao tác", "Khóa, mở khóa tài khoản"].map((t) => (
                <li key={t} className="flex items-start gap-2.5">
                  <CircleCheck className="mt-0.5 size-[18px] shrink-0 text-sidebar-pill" aria-hidden />
                  {t}
                </li>
              ))}
            </ul>
          </article>
        </Reveal>
      </div>
    </section>
  );
}

// ───────────────────────── room map ─────────────────────────

/**
 * The owner's real "Sơ đồ phòng" explained with two illustrations (both labelled "Minh họa"):
 * a building that fills up as you scroll, and a few tiles you can tap to see the three states.
 */
export function RoomMapShowcase() {
  return (
    <section id="so-do-phong" className={`${SHEET} py-16 lg:py-24`}>
      <div className="grid items-center gap-10 lg:grid-cols-2 lg:gap-14">
        <Reveal>
          <Eyebrow>Sơ đồ phòng</Eyebrow>
          <h2 className={H2}>Nhìn là biết phòng nào trống, phòng nào còn nợ</h2>
          <p className={LEAD}>Mỗi trạng thái có màu, chữ và biểu tượng riêng, đọc được cả khi màn hình tối hay nắng chói.</p>
          <div className="mt-8">
            <OccupancyBuilding />
          </div>
        </Reveal>
        <Reveal className="rounded-3xl border border-border bg-surface p-5 shadow-lift sm:p-6">
          <p className="mb-3 font-display text-lg font-bold text-foreground">Bấm vào phòng để đổi trạng thái</p>
          <MiniRoomMap />
          <p className="mt-3 text-[13px] text-muted-foreground">Minh họa · bấm thử</p>
        </Reveal>
      </div>
    </section>
  );
}

// ───────────────────────── AI + OCR ─────────────────────────

export function AssistantShowcase() {
  return (
    <section id="tro-ly" className={`${SHEET} pb-16 lg:pb-24`}>
      <div className="grid gap-4 lg:grid-cols-5">
        <Reveal className="rounded-[32px] bg-sidebar p-6 text-sidebar-foreground shadow-lift sm:p-8 lg:col-span-3">
          <p className="inline-flex items-center gap-1.5 rounded-full bg-sidebar-hover px-3 py-1 text-[13px] font-bold text-sidebar-pill">
            <Sparkles className="size-4" aria-hidden /> Trợ lý Homi
          </p>
          <h2 className="mt-4 font-display text-[28px] font-extrabold leading-tight tracking-tight text-sidebar-strong sm:text-[34px]">Hỏi bằng lời thường, trả lời bằng số liệu của bạn</h2>
          <p className="mt-3 max-w-xl text-[17px]">Trợ lý chỉ đọc dữ liệu bạn được phép xem và không tự thay đổi gì. Người thuê hỏi được về hóa đơn của chính mình.</p>
          <div className="mt-6 space-y-3" aria-label="Minh họa hội thoại">
            <p className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-md bg-sidebar-pill px-4 py-2.5 text-[15px] font-semibold text-primary">Tháng này còn ai chưa đóng tiền?</p>
            <div className="w-fit max-w-[92%] rounded-2xl rounded-bl-md bg-sidebar-hover px-4 py-3 text-[15px] text-sidebar-strong ring-1 ring-inset ring-sidebar-pill/20">
              <p>Còn 3 phòng, tổng {"9.425.000 ₫"}:</p>
              <ul className="mt-1.5 space-y-1 tabular-nums">
                <li>· A203 Vũ Thu Mai: 3.250.000 ₫ (quá hạn 2 ngày)</li>
                <li>· B105 Đỗ Tuấn: 2.900.000 ₫</li>
                <li>· B302 Lê Hà: 3.275.000 ₫</li>
              </ul>
            </div>
            <div className="flex flex-wrap gap-2">
              {["Doanh thu 6 tháng", "Hợp đồng sắp hết hạn", "Việc sửa chữa đang mở"].map((q) => (
                <span key={q} className="rounded-full px-3 py-1.5 text-[13px] font-semibold text-sidebar-strong ring-1 ring-inset ring-sidebar-pill/35">{q}</span>
              ))}
            </div>
          </div>
          <p className="mt-4 text-[13px] text-sidebar-muted">Minh họa · dữ liệu mẫu</p>
        </Reveal>
        <Reveal className="flex flex-col rounded-[32px] border border-border bg-surface p-6 shadow-card sm:p-8 lg:col-span-2">
          <IconTile icon={Camera} tone="coral" size="lg" />
          <h2 className="mt-4 font-display text-2xl font-extrabold tracking-tight text-primary">Chụp đồng hồ, có ngay chỉ số</h2>
          <p className="mt-2 text-[15px] text-muted-foreground-subtle">AI đọc số và cho biết độ tin cậy. Số lệch bất thường so với kỳ trước sẽ được đánh dấu để bạn kiểm tra lại.</p>
          <div className="relative mt-6 overflow-hidden rounded-2xl bg-sidebar p-5 ring-1 ring-inset ring-sidebar-hover [--scan-distance:120px]">
            <div className="mx-auto flex w-fit gap-1 rounded-lg bg-sidebar-hover p-2 ring-2 ring-sidebar-pill/25">
              {"01392".split("").map((d, i) => (
                <span key={i} className={cn("grid h-11 w-8 place-items-center rounded-md font-display text-2xl font-extrabold tabular-nums", i === 4 ? "bg-coral-strong text-on-strong" : "bg-sidebar-strong text-sidebar")}>
                  {d}
                </span>
              ))}
            </div>
            <span aria-hidden className="absolute inset-x-4 top-3 h-0.5 animate-scan-loop rounded-full bg-brand-bright shadow-[0_0_14px_3px] shadow-brand-bright/60" />
            <p className="mt-4 text-center text-[13px] font-semibold text-sidebar-foreground">kWh · công tơ phòng A203</p>
          </div>
          <div className="mt-3 flex items-center gap-3 rounded-2xl bg-coral-soft px-4 py-3">
            <Sparkles className="size-5 shrink-0 text-coral-strong" aria-hidden />
            <p className="min-w-0 flex-1 text-[15px]">
              Gợi ý <b className="tabular-nums">1.392 kWh</b>
            </p>
            <span className="rounded-full bg-surface px-2.5 py-1 text-[13px] font-bold tabular-nums text-success-strong">Tin cậy 96%</span>
          </div>
        </Reveal>
      </div>
    </section>
  );
}

// ───────────────────────── trust ─────────────────────────

export function TrustSection() {
  const points: Array<[typeof Lock, string, string, TileTone]> = [
    [Lock, "Dữ liệu tách riêng từng chủ nhà", "Cơ sở dữ liệu chặn ở từng dòng: chủ nhà này không đọc được dữ liệu của chủ nhà khác, người thuê chỉ thấy phòng của mình.", "teal"],
    [IdCard, "CCCD không lưu số đầy đủ", "Chỉ giữ 4 số cuối và mã băm một chiều, khi khách đã đồng ý. Ảnh giấy tờ ở kho riêng tư.", "sky"],
    [Landmark, "Tiền không bị đếm hai lần", "Mỗi giao dịch ngân hàng chỉ được ghi một lần. Hóa đơn, khoản thu không bị xóa: chỉ hủy hoặc đảo, có lý do và nhật ký.", "green"],
  ];
  return (
    <section id="an-toan" className="border-y border-border bg-surface">
      <div className={`${SHEET} grid gap-10 py-16 lg:grid-cols-[0.9fr_1.1fr] lg:py-20`}>
        <Reveal>
          <Eyebrow tone="info">An toàn dữ liệu</Eyebrow>
          <h2 className={H2}>Tiền và giấy tờ của khách được giữ cẩn thận</h2>
          <p className={LEAD}>Ảnh chụp chuyển khoản không được tính là đã trả. Chỉ khi ngân hàng xác nhận, hóa đơn mới đổi trạng thái.</p>
        </Reveal>
        <Reveal as="ul" group className="space-y-3">
          {points.map(([Icon, title, text, tone]) => (
            <li key={title} className="flex gap-4 rounded-3xl border border-border bg-background p-5">
              <IconTile icon={Icon} tone={tone} size="lg" />
              <div>
                <h3 className="font-display text-lg font-bold text-foreground">{title}</h3>
                <p className="mt-1 text-[15px] text-muted-foreground-subtle">{text}</p>
              </div>
            </li>
          ))}
        </Reveal>
      </div>
    </section>
  );
}

// ───────────────────────── FAQ, contact, footer ─────────────────────────

const faqs = [
  ["Có thu phí trên mỗi giao dịch không?", "Không. Tiền khách chuyển thẳng vào tài khoản ngân hàng của bạn, Homi chỉ đọc thông báo biến động số dư."],
  ["Hóa đơn được xác nhận đã trả thế nào?", "Khi ngân hàng (qua SePay) báo có tiền đúng mã thanh toán. Ảnh chụp chuyển khoản không được tính."],
  ["Khách trả thiếu hoặc chuyển nhầm nội dung thì sao?", "Trả thiếu: hóa đơn chuyển “Thanh toán một phần”, mã QR sau chỉ còn số tiền còn lại. Sai nội dung: giao dịch chờ bạn ghép tay vào đúng hóa đơn."],
  ["Thông tin CCCD có an toàn không?", "Chỉ lưu 4 số cuối và mã băm một chiều, khi khách đã đồng ý. Ảnh giấy tờ nằm ở kho riêng tư, không có đường dẫn công khai."],
  ["Cho nhân viên cùng quản lý được không?", "Được, từ gói Chuyên nghiệp. Mỗi người chỉ thấy khu trọ, tòa nhà được giao."],
  ["Trợ lý AI có tự sửa dữ liệu không?", "Không. Trợ lý chỉ đọc và trả lời trong phạm vi quyền của bạn, mọi thay đổi vẫn do bạn bấm xác nhận."],
] as const;

export function Faq() {
  return (
    <section id="hoi-dap" className={`${SHEET} py-16 lg:py-24`}>
      <div className="grid gap-8 lg:grid-cols-[0.8fr_1.2fr]">
        <Reveal>
          <Eyebrow>Hỏi đáp</Eyebrow>
          <h2 className={H2}>Câu hỏi chủ trọ hay gặp</h2>
          <p className={LEAD}>Chưa thấy câu bạn cần? Liên hệ ở cuối trang.</p>
        </Reveal>
        <FaqAccordion items={faqs} />
      </div>
    </section>
  );
}

export function Contact() {
  const email = process.env.NEXT_PUBLIC_CONTACT_EMAIL;
  const phone = process.env.NEXT_PUBLIC_CONTACT_PHONE;
  return (
    <section id="lien-he" className={`${SHEET} pb-16 lg:pb-20`}>
      <div className="surface-hero grid gap-8 rounded-[32px] p-7 sm:p-10 md:grid-cols-[1fr_auto] md:items-center lg:p-12">
        <div>
          <h2 className="font-display text-[30px] font-extrabold leading-tight tracking-tight text-hero-foreground sm:text-[38px]">Dùng thử miễn phí cho khu trọ của bạn</h2>
          <p className="mt-2 text-lg text-hero-muted">Tạo tài khoản trong 1 phút, miễn phí tới 10 phòng, không cần thẻ.</p>
          {email || phone ? (
            <ul className="mt-5 flex flex-wrap gap-2">
              {phone ? (
                <li>
                  <a href={`tel:${phone}`} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-hero-foreground/15 px-4 font-semibold tabular-nums text-hero-foreground hover:bg-hero-foreground/25">
                    <Phone className="size-4" aria-hidden /> {phone}
                  </a>
                </li>
              ) : null}
              {email ? (
                <li>
                  <a href={`mailto:${email}`} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-hero-foreground/15 px-4 font-semibold text-hero-foreground hover:bg-hero-foreground/25">
                    <Mail className="size-4" aria-hidden /> {email}
                  </a>
                </li>
              ) : null}
            </ul>
          ) : null}
        </div>
        <div className="flex flex-col items-stretch gap-3 sm:flex-row md:flex-col lg:flex-row">
          <Link href="/register" className={buttonVariants({ variant: "hero", size: "xl" })}>Tạo tài khoản</Link>
          <Link href="/login" className={cn(buttonVariants({ size: "xl", variant: "ghost" }), "text-hero-foreground ring-1 ring-inset ring-hero-foreground/40 hover:bg-hero-foreground/10")}>
            Đăng nhập
          </Link>
        </div>
        <FauxQr className="pointer-events-none absolute -bottom-10 -right-10 hidden size-48 rotate-12 opacity-10 lg:block" seed={3} />
      </div>
    </section>
  );
}

export function MarketingFooter() {
  const cols: Array<[string, Array<[string, string]>]> = [
    ["Sản phẩm", [["#tinh-nang", "Tính năng"], ["#phan-he", "Cho ai"], ["#tro-ly", "Trợ lý AI"], ["#bang-gia", "Bảng giá"]]],
    ["Tài khoản", [["/login", "Đăng nhập"], ["/register", "Đăng ký"], ["/forgot-password", "Quên mật khẩu"]]],
    ["Hỗ trợ", [["#hoi-dap", "Hỏi đáp"], ["#an-toan", "An toàn dữ liệu"], ["#lien-he", "Liên hệ"]]],
  ];
  return (
    <footer className="bg-sidebar text-sidebar-foreground">
      <div className={`${SHEET} grid gap-10 py-12 md:grid-cols-[1.2fr_2fr]`}>
        <div>
          <Logo inverted />
          <p className="mt-3 max-w-xs text-[15px]">Nền tảng quản lý nhà trọ cho chủ nhà Việt: điện nước, hóa đơn, thu tiền VietQR, sửa chữa.</p>
          <p className="mt-4 inline-flex items-center gap-2 rounded-full bg-sidebar-hover px-3 py-1.5 text-[13px] font-semibold text-sidebar-strong">
            <Building2 className="size-4 text-sidebar-pill" aria-hidden /> Web · iOS · Android
          </p>
        </div>
        <nav aria-label="Liên kết cuối trang" className="grid grid-cols-2 gap-8 sm:grid-cols-3">
          {cols.map(([title, links]) => (
            <div key={title}>
              <p className="text-[13px] font-bold text-sidebar-muted">{title}</p>
              <ul className="mt-3 space-y-1">
                {links.map(([href, label]) => (
                  <li key={href}>
                    {href.startsWith("#") ? (
                      <a href={href} className="inline-flex min-h-9 items-center text-[15px] font-medium text-sidebar-strong hover:text-sidebar-pill">{label}</a>
                    ) : (
                      <Link href={href} className="inline-flex min-h-9 items-center text-[15px] font-medium text-sidebar-strong hover:text-sidebar-pill">{label}</Link>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>
      </div>
      <div className="border-t border-sidebar-hover">
        <p className={`${SHEET} py-5 text-[13px] text-sidebar-muted`}>© 2026 Homi · Quản lý nhà trọ</p>
      </div>
    </footer>
  );
}

