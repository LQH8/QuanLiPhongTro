"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Download, ShieldCheck, ShieldOff } from "lucide-react";
import { CONSENT_PURPOSE_TEXT } from "@smarthost/shared";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/input";
import { toastResult } from "@/components/forms/use-action-form";
import { safeAction } from "@/lib/safe-action";
import { grantMyIdConsentAction, withdrawMyIdConsentAction } from "@/lib/server/contract-doc-actions";

/** The renter's data rights: give / withdraw the CCCD consent and download their own data (Luật 91/2025). */
export function PrivacyControls({ consented, demo }: { consented: boolean; demo: boolean }) {
  const router = useRouter();
  const [pending, start] = React.useTransition();
  const [sure, setSure] = React.useState(false);
  const run = (grant: boolean) =>
    start(async () => {
      const r = grant ? await safeAction(grantMyIdConsentAction()) : await safeAction(withdrawMyIdConsentAction());
      if (toastResult(r, grant ? "Đã ghi nhận đồng ý của bạn" : "Đã rút đồng ý, đã xóa thông tin CCCD khỏi hồ sơ")) {
        setSure(false);
        router.refresh();
      }
    });
  return (
    <div className="space-y-4">
      <p className="text-[15px] text-muted-foreground">{CONSENT_PURPOSE_TEXT}</p>
      {consented ? (
        <div className="space-y-3 rounded-2xl border border-border bg-surface-muted p-4">
          <label htmlFor="withdraw-sure" className="flex items-start gap-2 text-[15px]">
            <Checkbox id="withdraw-sure" checked={sure} onChange={(e) => setSure(e.target.checked)} className="mt-1" />
            Tôi hiểu: khi rút, mã đối chiếu và 4 số cuối CCCD bị xóa khỏi hồ sơ, chủ nhà được báo và có thể cần xác minh lại khi lập hợp đồng. Văn bản hợp đồng đã lập và nhật ký hệ thống không sửa được nên vẫn giữ 4 số cuối.
          </label>
          <Button type="button" variant="outline" onClick={() => run(false)} disabled={!sure} loading={pending} loadingText="Đang rút…">
            <ShieldOff aria-hidden /> Rút đồng ý
          </Button>
        </div>
      ) : (
        <Button type="button" onClick={() => run(true)} loading={pending} loadingText="Đang ghi nhận…">
          <ShieldCheck aria-hidden /> Tôi đồng ý
        </Button>
      )}
      <div className="border-t border-border pt-4">
        {demo ? (
          <p className="text-[13px] text-muted-foreground-subtle">Bản demo không có dữ liệu cá nhân thật để tải.</p>
        ) : (
          <Button asChild variant="outline">
            <a href="/api/portal/my-data" download>
              <Download aria-hidden /> Tải dữ liệu của tôi (JSON)
            </a>
          </Button>
        )}
      </div>
    </div>
  );
}
