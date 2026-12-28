import Link from "next/link";
import { ArrowLeft, ScrollText } from "lucide-react";
import { formatDate } from "@smarthost/shared";
import { FilterChips } from "@/components/owner/filter-chips";
import { Avatar } from "@/components/ui/avatar";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { EmptyState } from "@/components/ui/states";
import { ownerContext, sp, type SearchParams } from "@/lib/page";

export const metadata = { title: "Ai đã làm gì" };

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const clock = new Intl.DateTimeFormat("vi-VN", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Ho_Chi_Minh" });
const timeOf = (at: string) => clock.format(new Date(at));
const PATH = "/dashboard/employees/activity";

/** The landlord's view of the audit log, in words. Read only; managers and staff cannot open it (capability + RLS). */
export default async function OwnerActivityPage({ searchParams }: { searchParams: SearchParams }) {
  const { user, ds, ownerId } = await ownerContext("employee.manage");
  const params = await searchParams;
  const by = sp(params, "by");
  const actorId = by && UUID.test(by) ? by : undefined;
  const beforeParam = Number(sp(params, "before"));
  const before = Number.isSafeInteger(beforeParam) && beforeParam > 0 ? beforeParam : undefined;
  const [page, employees] = await Promise.all([ds.listOwnerActivity(ownerId, { actorId, before }), ds.listEmployees(ownerId)]);
  const people = [{ id: user.id, name: "Bạn" }, ...employees.flatMap((e) => (e.user_id ? [{ id: e.user_id, name: e.full_name }] : []))];
  const href = (q: { by?: string; before?: number }) => {
    const s = new URLSearchParams();
    if (q.by) s.set("by", q.by);
    if (q.before) s.set("before", String(q.before));
    return s.size ? `${PATH}?${s}` : PATH;
  };
  const days = new Map<string, typeof page.items>();
  for (const i of page.items) {
    const day = formatDate(i.at);
    days.set(day, [...(days.get(day) ?? []), i]);
  }
  return (
    <>
      <PageHeader
        title="Ai đã làm gì"
        description="Thu tiền, hóa đơn, hợp đồng, điện nước, sửa chữa và cài đặt. Chỉ bạn xem được trang này."
        actions={
          <Link href="/dashboard/employees" className={buttonVariants({ variant: "outline" })}>
            <ArrowLeft aria-hidden /> Nhân viên
          </Link>
        }
      />
      <FilterChips
        label="Lọc theo người"
        className="mb-4"
        items={[{ href: href({}), label: "Tất cả", active: !actorId }, ...people.map((p) => ({ href: href({ by: p.id }), label: p.name, active: actorId === p.id }))]}
      />
      <Card>
        {page.items.length === 0 ? (
          <EmptyState icon={ScrollText} title={before ? "Phần này không có việc đáng chú ý" : "Chưa có việc nào"} description="Khi bạn hoặc nhân viên thu tiền, sửa hóa đơn, ghi điện nước, việc đó hiện ở đây." />
        ) : (
          [...days].map(([day, items]) => (
            <section key={day} aria-label={`Ngày ${day}`} className="border-b border-border last:border-0">
              <h2 className="px-5 pb-1 pt-4 text-[14px] font-semibold text-muted-foreground-subtle">{day}</h2>
              <ul className="divide-y divide-border">
                {items.map((i) => (
                  <li key={i.id} className="flex gap-3 px-5 py-3">
                    <Avatar name={i.actorName} className="size-9 shrink-0 text-[13px]" />
                    <div className="min-w-0">
                      <p className="text-[15px] [overflow-wrap:anywhere]">{i.text}</p>
                      <p className="text-[13px] text-muted-foreground-subtle">
                        {i.actorId === user.id ? "Bạn" : i.actorName}, <time dateTime={i.at}>{timeOf(i.at)}</time>
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          ))
        )}
      </Card>
      {page.nextBefore || before ? (
        <div className="mt-4 flex justify-center gap-2">
          {before ? (
            <Link href={href({ by: actorId })} className={buttonVariants({ variant: "ghost" })}>
              Về mới nhất
            </Link>
          ) : null}
          {page.nextBefore ? (
            <Link href={href({ by: actorId, before: page.nextBefore })} className={buttonVariants({ variant: "secondary" })}>
              Xem cũ hơn
            </Link>
          ) : null}
        </div>
      ) : null}
    </>
  );
}
