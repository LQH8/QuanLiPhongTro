"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/input";
import { toastResult } from "@/components/forms/use-action-form";
import { safeAction } from "@/lib/safe-action";
import { signContractDocumentAction } from "@/lib/server/contract-doc-actions";

/** The renter accepts one stored version of the contract with their own account (sign_contract_document). */
export function ContractSignForm({ documentId, version }: { documentId: string; version: number }) {
  const router = useRouter();
  const [agreed, setAgreed] = React.useState(false);
  const [pending, start] = React.useTransition();
  const sign = () =>
    start(async () => {
      const r = await safeAction(signContractDocumentAction({ documentId, agreed: true }));
      if (toastResult(r, "Đã xác nhận ký hợp đồng")) router.refresh();
    });
  return (
    <div className="grid gap-3 rounded-2xl border border-border bg-surface-muted p-4">
      <label className="flex items-start gap-2 text-base">
        <Checkbox checked={agreed} onChange={(e) => setAgreed(e.target.checked)} className="mt-1" />
        Tôi đã đọc toàn bộ văn bản hợp đồng phiên bản {version} và đồng ý ký. Tôi đồng ý dùng lần xác nhận bằng tài khoản Homi này làm chữ ký điện tử của tôi cho văn bản này.
      </label>
      <Button type="button" onClick={sign} disabled={!agreed || pending} loading={pending} loadingText="Đang ký…" className="justify-self-start">
        Ký hợp đồng
      </Button>
    </div>
  );
}
