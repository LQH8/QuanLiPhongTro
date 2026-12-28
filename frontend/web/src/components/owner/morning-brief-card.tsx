"use client";

import * as React from "react";
import { RefreshCw, Sunrise } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { IconTile } from "@/components/ui/icon-tile";
import { safeAction } from "@/lib/safe-action";
import { morningBriefAction, type MorningBrief } from "@/lib/server/brief-actions";

/** Read on request, so an AI use is only spent when the landlord wants it. Kept for the tab's visit, not stored. */
export function MorningBriefCard() {
  const [brief, setBrief] = React.useState<MorningBrief | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [pending, start] = React.useTransition();
  const load = () =>
    start(async () => {
      const r = await safeAction(morningBriefAction());
      if (r.ok) {
        setBrief(r.data);
        setError(null);
      } else setError(r.error.message);
    });
  return (
    <Card className="p-5" role="region" aria-label="Bản tin sáng">
      <div className="flex flex-wrap items-center gap-3">
        <IconTile icon={Sunrise} tone="amber" />
        <div className="min-w-0 flex-1 basis-40">
          <h2 className="font-display text-[19px] font-bold text-primary">Bản tin sáng{brief ? ` ${brief.date}` : ""}</h2>
          <p className="text-[13px] text-muted-foreground-subtle">
            {brief ? (brief.source === "ai" ? "AI viết từ số liệu của bạn, đã đối chiếu các con số" : "Tóm tắt tự động từ số liệu của bạn") : "Việc nào gấp nhất hôm nay, gói trong vài câu."}
          </p>
        </div>
        <Button type="button" variant={brief ? "ghost" : "soft"} onClick={load} loading={pending} loadingText="Đang tóm tắt…">
          {brief ? <RefreshCw aria-hidden /> : null}
          {brief ? "Làm mới" : "Đọc bản tin"}
        </Button>
      </div>
      <div aria-live="polite">
        {brief ? (
          <ul className="mt-4 max-w-prose space-y-2 text-[16px]">
            {brief.lines.map((l, i) => (
              <li key={i}>{l}</li>
            ))}
          </ul>
        ) : null}
        {error ? <p className="mt-3 text-[15px] text-danger-strong">{error}</p> : null}
      </div>
    </Card>
  );
}
