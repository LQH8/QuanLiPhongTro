import { Suspense } from "react";
import Link from "next/link";
import { LogIn, MailOpen, UserPlus } from "lucide-react";
import { homePathFor } from "@smarthost/shared";
import { Logo } from "@/components/layout/logo";
import { buttonVariants } from "@/components/ui/button";
import { PageSkeleton } from "@/components/ui/skeleton";
import { InvitationList } from "@/components/shared/invitation-list";
import { getSessionUser } from "@/lib/auth/session";
import { getMyInvitations } from "@/lib/invitations";
import { VividCanvas } from "@/components/layout/app-canvas";

export const metadata = { title: "Lời mời" };

/**
 * The link owners share. Signed in → invitations addressed to the person's confirmed email (renter link or employee
 * role). Not signed in → how to get there (sign in / create a renter account with the invited email).
 */
export default function InvitationsPage() {
  return (
    <main id="main" className="relative isolate flex min-h-dvh flex-col items-center px-4 py-10 sm:py-14">
      <VividCanvas />
      <Logo />
      <Suspense fallback={<div className="mt-6 w-full max-w-lg"><PageSkeleton /></div>}>
        <InvitationsBody />
      </Suspense>
    </main>
  );
}

function SignedOutCard() {
  return (
    <section className="mt-6 w-full max-w-lg rounded-3xl border border-border bg-surface px-5 py-7 shadow-lift sm:px-8" aria-labelledby="inv-title">
      <h1 id="inv-title" className="font-display text-[28px] font-extrabold tracking-tight text-primary">Bạn được mời dùng Homi</h1>
      <p className="mt-2 text-[15px] text-muted-foreground-subtle">
        Chủ nhà đã tạo lời mời để bạn xem phòng, hóa đơn, trả tiền bằng QR và báo sửa chữa — hoặc để bạn làm quản lý/nhân viên. Đăng nhập để xem và nhận lời mời.
      </p>
      <p className="mt-3 rounded-xl bg-info-soft px-3 py-2.5 text-[14px] text-info-strong">
        Dùng đúng email chủ nhà đã mời, và xác nhận email đó (mở thư Homi gửi khi đăng ký) trước khi nhận lời mời.
      </p>
      <div className="mt-6 grid gap-3 sm:grid-cols-2">
        <Link href="/login?next=/invitations" className={buttonVariants({ size: "lg" })}>
          <LogIn aria-hidden /> Đăng nhập
        </Link>
        <Link href="/register?as=TENANT&next=/invitations" className={buttonVariants({ variant: "secondary", size: "lg" })}>
          <UserPlus aria-hidden /> Tạo tài khoản người thuê
        </Link>
      </div>
      <p className="mt-4 text-center text-[14px] text-muted-foreground-subtle">
        Được mời làm quản lý hoặc nhân viên?{" "}
        <Link href="/register?as=EMPLOYEE&next=/invitations" className="inline-flex min-h-11 items-center font-bold text-secondary hover:underline">
          Tạo tài khoản nhân viên
        </Link>
      </p>
    </section>
  );
}

async function InvitationsBody() {
  const user = await getSessionUser();
  if (!user) return <SignedOutCard />;
  const items = await getMyInvitations();
  const home = homePathFor(user.roles);
  return (
    <section className="mt-6 w-full max-w-lg rounded-3xl border border-border bg-surface px-5 py-7 shadow-lift sm:px-8" aria-labelledby="inv-title">
      <h1 id="inv-title" className="font-display text-[28px] font-extrabold tracking-tight text-primary">Lời mời</h1>
      <p className="mt-1 text-[15px] text-muted-foreground-subtle">
        {user.email ? <>Lời mời gửi tới email <span className="font-semibold text-foreground">{user.email}</span>. </> : null}Chỉ nhận lời mời từ chủ nhà bạn biết.
      </p>
      <div className="mt-5">
        {items.length ? (
          <InvitationList items={items} />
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
