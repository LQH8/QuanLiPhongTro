import Link from "next/link";
import { BriefcaseBusiness, LogIn, LogOut, UserPlus } from "lucide-react";
import type { mutations } from "@smarthost/api-client";
import { Button, buttonVariants } from "@/components/ui/button";
import { IconTile } from "@/components/ui/icon-tile";
import { InvitationList, type InvitationCardItem } from "@/components/shared/invitation-list";
import { signOutAction } from "@/lib/server/auth-actions";

const JOB = {
  STAFF: { name: "nhân viên", text: "Ghi điện nước và xử lý yêu cầu sửa chữa" },
  MANAGER: { name: "quản lý", text: "Quản lý khách thuê, hợp đồng, hóa đơn và thu tiền" },
} as const;

/**
 * /invitations?invite=<id>: the link a landlord sends to one employee. Says who invites and for which job, then offers
 * the one next step for this visitor: create the account, sign in, switch account, or accept.
 */
export function PersonalInvitation({
  id,
  preview,
  userEmail,
  mine,
  ownerAccount,
}: {
  id: string;
  preview: mutations.InvitationPreview;
  /** null = not signed in */
  userEmail: string | null;
  /** this invitation among the signed-in person's own (their confirmed email matches) */
  mine: InvitationCardItem | undefined;
  ownerAccount: boolean;
}) {
  const job = JOB[preview.role];
  const back = encodeURIComponent(`/invitations?invite=${id}`);
  return (
    <section className="mt-6 w-full max-w-lg rounded-3xl border border-border bg-surface px-5 py-7 shadow-lift sm:px-8" aria-labelledby="inv-title">
      <IconTile icon={BriefcaseBusiness} tone="sky" size="lg" />
      <h1 id="inv-title" className="mt-4 font-display text-[28px] font-extrabold leading-tight tracking-tight text-primary">
        {preview.ownerName} mời bạn làm {job.name}
      </h1>
      <dl className="mt-4 grid gap-3 rounded-2xl bg-surface-muted p-4 text-[15px]">
        <div>
          <dt className="text-muted-foreground-subtle">Việc của bạn</dt>
          <dd className="font-semibold">{job.text}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground-subtle">Phụ trách</dt>
          <dd className="font-semibold">{preview.role === "MANAGER" ? "Mọi khu trọ" : preview.propertyNames.join(", ") || "Chủ nhà sẽ giao sau"}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground-subtle">Email được mời</dt>
          <dd className="font-semibold [overflow-wrap:anywhere]">{preview.email}</dd>
        </div>
      </dl>

      {mine ? (
        <div className="mt-5">
          <InvitationList items={[mine]} ownerAccount={ownerAccount} />
        </div>
      ) : userEmail === null ? (
        <>
          <p className="mt-4 text-[15px] text-muted-foreground-subtle">
            Tạo tài khoản bằng đúng email trên, bấm link xác nhận trong hộp thư, đăng nhập rồi nhận lời mời.
          </p>
          <div className="mt-4 grid gap-3">
            <Link href={`/register?as=EMPLOYEE&next=${back}`} className={buttonVariants({ size: "xl" })}>
              <UserPlus aria-hidden /> Tạo tài khoản {job.name}
            </Link>
            <Link href={`/login?next=${back}`} className={buttonVariants({ variant: "secondary", size: "lg" })}>
              <LogIn aria-hidden /> Đã có tài khoản, đăng nhập
            </Link>
          </div>
        </>
      ) : (
        <>
          <p className="mt-4 rounded-xl bg-warning-soft px-3 py-2.5 text-[15px] text-warning-strong">
            Bạn đang đăng nhập bằng <span className="font-semibold [overflow-wrap:anywhere]">{userEmail}</span>, khác với email được mời. Đăng xuất rồi mở lại
            link này, hoặc nhờ chủ nhà sửa email trong lời mời.
          </p>
          <form action={signOutAction} className="mt-4">
            <Button type="submit" variant="secondary" size="lg" className="w-full">
              <LogOut aria-hidden /> Đăng xuất
            </Button>
          </form>
        </>
      )}
    </section>
  );
}
