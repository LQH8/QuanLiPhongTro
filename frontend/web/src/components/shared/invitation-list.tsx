"use client";

import { useRouter } from "next/navigation";
import { BriefcaseBusiness, House } from "lucide-react";
import { formatDate } from "@smarthost/shared";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Badge } from "@/components/ui/badge";
import { IconTile } from "@/components/ui/icon-tile";
import { toastResult } from "@/components/forms/use-action-form";
import { safeAction } from "@/lib/safe-action";
import { acceptInvitationAction } from "@/lib/server/invitation-actions";

/** Serializable invitation (from lib/invitations.ts getMyInvitations — server only). */
export interface InvitationCardItem {
  kind: "tenant" | "employee";
  invitationId: string;
  ownerName: string;
  role: string;
  createdAt: string;
  sample?: boolean;
}

const ROLE_LABEL: Record<string, string> = { MANAGER: "Quản lý", STAFF: "Nhân viên", TENANT: "Người thuê" };

function titleOf(i: InvitationCardItem) {
  return i.kind === "tenant" ? "Lời mời làm người thuê" : `Lời mời làm ${ROLE_LABEL[i.role] ?? "nhân viên"}`;
}

/**
 * Pending invitations addressed to the signed-in person's confirmed email. "Nhận lời mời" accepts exactly ONE
 * (the DB re-checks email, expiry and status); on success the new role applies from the next request.
 */
export function InvitationList({ items, ownerAccount = false }: { items: InvitationCardItem[]; /** signed in as a landlord: accepting a job changes the account */ ownerAccount?: boolean }) {
  return (
    <ul className="space-y-3" aria-label="Lời mời đang chờ">
      {items.map((i) => (
        <InvitationCard key={i.invitationId} item={i} ownerAccount={ownerAccount} />
      ))}
    </ul>
  );
}

/** What accepting grants — shown in the confirm step before anything is written. */
function consequenceOf(i: InvitationCardItem, ownerAccount: boolean) {
  if (i.kind === "tenant") return "Bạn sẽ xem được phòng, hóa đơn và gửi yêu cầu sửa chữa.";
  const job = `Bạn sẽ có quyền ${ROLE_LABEL[i.role] ?? "Nhân viên"} trong khu trọ của chủ nhà này.`;
  return ownerAccount ? `${job} Tài khoản chủ nhà của bạn chưa có dữ liệu nên sẽ chuyển thành tài khoản nhân viên.` : job;
}

function InvitationCard({ item, ownerAccount }: { item: InvitationCardItem; ownerAccount: boolean }) {
  const router = useRouter();
  const owner = item.ownerName || "chủ nhà";
  const accept = async () => {
    const r = await safeAction(acceptInvitationAction({ kind: item.kind, invitationId: item.invitationId }));
    if (toastResult(r, "Đã nhận lời mời") && r.ok) {
      router.push(r.data.next);
      router.refresh();
    }
  };
  return (
    <li className="flex flex-col gap-3 rounded-2xl border border-border bg-surface p-4 text-left shadow-card sm:flex-row sm:items-center">
      <IconTile icon={item.kind === "tenant" ? House : BriefcaseBusiness} tone={item.kind === "tenant" ? "teal" : "sky"} />
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-2 text-[16px] font-bold">
          {titleOf(item)}
          {item.sample ? <Badge tone="warning">Mẫu</Badge> : null}
        </p>
        <p className="text-[15px] text-muted-foreground-subtle">
          Từ <span className="font-semibold text-foreground">{item.ownerName || "chủ nhà"}</span> · {formatDate(item.createdAt)}
        </p>
      </div>
      <ConfirmDialog
        tone="primary"
        title={`Nhận lời mời của ${owner}?`}
        description={`${consequenceOf(item, ownerAccount)} Chỉ nhận nếu bạn biết chủ nhà này.`}
        confirmLabel="Nhận lời mời"
        onConfirm={accept}
        trigger={<Button className="sm:shrink-0">Nhận lời mời</Button>}
      />
    </li>
  );
}
