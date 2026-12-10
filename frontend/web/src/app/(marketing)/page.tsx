import { Suspense } from "react";
import { distance } from "@smarthost/config";
import { Benefits, Contact, Faq, Hero, MarketingFooter, MarketingHeader, RoomMapShowcase } from "@/components/marketing/sections";
import { PricingPlans } from "@/components/marketing/pricing";
import { StickyCta } from "@/components/marketing/sticky-cta";
import { Skeleton } from "@/components/ui/skeleton";
import "@/styles/marketing.css";

/** Scroll-reveal travel, from the motion tokens (read by styles/marketing.css). */
const motionVars = { "--reveal-distance": `${distance.reveal}px` } as React.CSSProperties;

export default function LandingPage() {
  return (
    <>
      <MarketingHeader />
      <main id="main" style={motionVars}>
        <Hero id="gioi-thieu" />
        <Benefits />
        <RoomMapShowcase />
        <section id="bang-gia" className="border-t border-border">
          <div className="mx-auto max-w-[1200px] px-4 py-14 sm:px-6 lg:px-8 lg:py-20">
            <h2 className="text-[28px] font-semibold text-foreground sm:text-[32px]">Bảng giá</h2>
            <Suspense fallback={<div className="mt-8 grid gap-4 lg:grid-cols-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-80 rounded-2xl" />)}</div>}>
              <PricingPlans />
            </Suspense>
          </div>
        </section>
        <Faq />
        <Contact />
      </main>
      <MarketingFooter />
      <StickyCta heroId="gioi-thieu" endId="lien-he" />
    </>
  );
}
