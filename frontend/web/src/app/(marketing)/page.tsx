import { Suspense } from "react";
import { distance } from "@smarthost/config";
import {
  AssistantShowcase, Contact, Faq, Hero, MarketingFooter, MarketingHeader, MonthFlow, RoomMapShowcase, SHEET, Subsystems, TrustSection,
} from "@/components/marketing/sections";
import { PricingPlans } from "@/components/marketing/pricing";
import { StickyCta } from "@/components/marketing/sticky-cta";
import { Reveal } from "@/components/marketing/reveal";
import { Skeleton } from "@/components/ui/skeleton";
import { VividCanvas } from "@/components/layout/app-canvas";
import "@/styles/marketing.css";

/** Scroll-reveal travel, from the motion tokens (read by styles/marketing.css). */
const motionVars = { "--reveal-distance": `${distance.reveal}px` } as React.CSSProperties;

export default function LandingPage() {
  return (
    <>
      <VividCanvas />
      <MarketingHeader />
      <main id="main" style={motionVars}>
        <Hero id="gioi-thieu" />
        <MonthFlow />
        <Subsystems />
        <RoomMapShowcase />
        <AssistantShowcase />
        <TrustSection />
        <section id="bang-gia" className={`${SHEET} py-16 lg:py-24`}>
          <Reveal className="max-w-3xl">
            <p className="mb-3 inline-flex rounded-full bg-brand-soft px-3 py-1 text-[13px] font-bold text-brand-strong">Bảng giá</p>
            <h2 className="font-display text-[30px] font-extrabold leading-[1.15] tracking-tight text-primary sm:text-[38px]">Bắt đầu miễn phí, nâng gói khi khu trọ lớn lên</h2>
            <p className="mt-3 text-lg text-muted-foreground-subtle">Không thu phí trên giao dịch. Đổi gói hoặc hủy bất cứ lúc nào.</p>
          </Reveal>
          <Suspense fallback={<div className="mt-10 grid gap-4 lg:grid-cols-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-96 rounded-3xl" />)}</div>}>
            <PricingPlans />
          </Suspense>
        </section>
        <div className="border-t border-border/70">
          <Faq />
        </div>
        <div>
          <Contact />
        </div>
      </main>
      <MarketingFooter />
      <StickyCta heroId="gioi-thieu" endId="lien-he" />
    </>
  );
}
