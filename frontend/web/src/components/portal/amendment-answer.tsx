"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { toastResult } from "@/components/forms/use-action-form";
import { safeAction } from "@/lib/safe-action";
import { respondAmendmentAction } from "@/lib/server/contract-doc-actions";

/** The primary renter agrees to or declines the landlord's annex (respond_contract_amendment). */
export function AmendmentAnswer({ amendmentId }: { amendmentId: string }) {
  const router = useRouter();
  const [pending, start] = React.useTransition();
  const answer = (accept: boolean) =>
    start(async () => {
      const r = await safeAction(respondAmendmentAction({ amendmentId, accept }));
      if (toastResult(r, accept ? "Đã đồng ý phụ lục, hợp đồng được gia hạn" : "Đã từ chối phụ lục")) router.refresh();
    });
  return (
    <div className="flex flex-wrap gap-2">
      <Button type="button" onClick={() => answer(true)} loading={pending} loadingText="Đang gửi…">
        Đồng ý phụ lục
      </Button>
      <Button type="button" variant="outline" onClick={() => answer(false)} disabled={pending}>
        Từ chối
      </Button>
    </div>
  );
}
