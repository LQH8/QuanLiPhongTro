import { Suspense } from "react";
import Link from "next/link";
import { BriefcaseBusiness, ChevronRight, House, LogIn, MailOpen } from "lucide-react";
import { homePathFor } from "@smarthost/shared";
import { Logo } from "@/components/layout/logo";
import { buttonVariants } from "@/components/ui/button";
import { PageSkeleton } from "@/components/ui/skeleton";
import { InvitationList } from "@/components/shared/invitation-list";
import { getSessionUser } from "@/lib/auth/session";
import { getInvitationPreview, getMyInvitations, inviteIdOf } from "@/lib/invitations";
import { IconTile } from "@/components/ui/icon-tile";
import { sp, type SearchParams } from "@/lib/page";
import { PersonalInvitation } from "./personal-invitation";
import { VividCanvas } from "@/components/layout/app-canvas";

export const metadata = { title: "Lời mời" };

/**
 * The link owners share. Signed in → invitations addressed to the person's confirmed email (renter link or employee
 * role). Not signed in → how to get there. With ?invite=<id> (an employee's personal link) the page says who invites.
 */
export default function InvitationsPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <main id="main" className="relative isolate flex min-h-dvh flex-col items-center px-4 py-10 sm:py-14">
      <VividCanvas />
      <Logo />
      <Suspense fallback={<div className="mt-6 w-full max-w-lg"><PageSkeleton /></div>}>
        <InvitationsBody searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

const ACCOUNTS = [
  { as: "TENANT", icon: House, tone: "teal", title: "Tôi là người thuê", text: "Xem phòng, hóa đơn, trả tiền, báo sửa chữa", label: "Tạo tài khoản người thuê" },
  { as: "EMPLOYEE", icon: BriefcaseBusiness, tone: "sky", title: "Tôi là nhân viên, quản lý", text: "Làm việc cho chủ nhà đã mời", label: "Tạo tài khoản nhân viên" },
] as const;

function SignedOutCard({ expired }: { expired: boolean }) {
  return (
    <section className="mt-6 w-full max-w-lg rounded-3xl border border-border bg-surface px-5 py-7 shadow-lift sm:px-8" aria-labelledby="inv-title">
      <h1 id="inv-title" className="font-display text-[28px] font-extrabold tracking-tight text-primary">Bạn được mời dùng Homi</h1>
      <p className="mt-2 text-[15px] text-muted-foreground-subtle">
        Dùng đúng email chủ nhà đã mời. Chưa có tài khoản thì chọn một trong hai:
      </p>
      {expired ? <ExpiredNote /> : null}
      <ul className="mt-5 grid gap-3">
        {ACCOUNTS.map((a) => (
          <li key={a.as}>
            <Link
              href={`/register?as=${a.as}&next=/invitations`}
              aria-label={`${a.title}: ${a.label}`}
              className="motion-press flex items-center gap-3 rounded-2xl border border-border-strong bg-surface p-4 transition-colors hover:bg-surface-muted"
            >
              <IconTile icon={a.icon} tone={a.tone} />
              <span className="min-w-0 flex-1">
                <span className="block text-[16px] font-bold">{a.title}</span>
                <span className="block text-[14px] text-muted-foreground-subtle">{a.text}</span>
              </span>
              <ChevronRight className="size-5 shrink-0 text-muted-foreground-subtle" aria-hidden />
            </Link>
          </li>
        ))}
      </ul>
      <Link href="/login?next=/invitations" className={buttonVariants({ size: "lg", className: "mt-4 w-full" })}>
        <LogIn aria-hidden /> Đã có tài khoản, đăng nhập
      </Link>
    </section>
  );
}

function ExpiredNote() {
  return <p className="mt-3 rounded-xl bg-warning-soft px-3 py-2.5 text-[15px] text-warning-strong">Lời mời trong link này đã được nhận hoặc đã hủy. Hỏi lại chủ nhà nếu bạn chưa nhận được việc.</p>;
}

async function InvitationsBody({ searchParams }: { searchParams: SearchParams }) {
  const id = inviteIdOf(sp(await searchParams, "invite"));
  const user = await getSessionUser();
  const [items, preview] = await Promise.all([user ? getMyInvitations() : [], id ? getInvitationPreview(id) : null]);
  const ownerAccount = Boolean(user?.roles.includes("OWNER"));
  if (id && preview) {
    return (
      <PersonalInvitation
        id={id}
        preview={preview}
        userEmail={user ? (user.email ?? "") : null}
        mine={items.find((i) => i.kind === "employee" && i.invitationId === id)}
        ownerAccount={ownerAccount}
      />
    );
  }
  if (!user) return <SignedOutCard expired={Boolean(id)} />;
  const home = homePathFor(user.roles);
  return (
    <section className="mt-6 w-full max-w-lg rounded-3xl border border-border bg-surface px-5 py-7 shadow-lift sm:px-8" aria-labelledby="inv-title">
      <h1 id="inv-title" className="font-display text-[28px] font-extrabold tracking-tight text-primary">Lời mời</h1>
      <p className="mt-1 text-[15px] text-muted-foreground-subtle">
        {user.email ? <>Lời mời gửi tới email <span className="font-semibold text-foreground">{user.email}</span>. </> : null}Chỉ nhận lời mời từ chủ nhà bạn biết.
      </p>
      {id ? <ExpiredNote /> : null}
      <div className="mt-5">
        {items.length ? (
          <InvitationList items={items} ownerAccount={ownerAccount} />
        ) : (
          <div className="flex flex-col items-center gap-2 rounded-2xl bg-surface-muted px-4 py-8 text-center">
            <MailOpen className="size-8 text-muted-foreground-subtle" aria-hidden />
            <p className="text-[16px] font-bold">Chưa có lời mời nào</p>
            <p className="text-[15px] text-muted-foreground-subtle">
              Nhờ chủ nhà tạo lời mời bằng đúng email bạn dùng để đăng nhập. Homi không tự gửi email — chủ nhà sẽ gửi bạn liên kết tới trang này.
            </p>
          </div>
        )}
      </div>
      <div className="mt-6 flex justify-end">
        <Link href={home} className={buttonVariants({ variant: "secondary" })}>
          {home === "/onboarding" ? "Quay lại" : "Về trang chính"}
        </Link>
      </div>
    </section>
  );
}
