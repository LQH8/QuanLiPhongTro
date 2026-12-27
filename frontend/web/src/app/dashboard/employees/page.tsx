import Link from "next/link";
import { Building2, CalendarCheck, Check, ClipboardList, Lock, Mail, Minus, Phone, ScrollText, UserCog, Wrench } from "lucide-react";
import { EMPLOYEE_STATUS, formatDate, ROLE_LABEL, ROLE_CAPABILITIES, type Capability } from "@smarthost/shared";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { EmptyState } from "@/components/ui/states";
import { StatusBadge } from "@/components/ui/badge";
import { Avatar } from "@/components/ui/avatar";
import { IconTile } from "@/components/ui/icon-tile";
import { CancelInviteButton, EditEmployeeDialog, InviteEmployeeDialog, InviteLinkDialog } from "@/components/forms/employee-forms";
import { EmployeeLockButton } from "@/components/forms/employee-lock-button";
import { Stagger } from "@/components/motion/stagger";
import { ownerContext } from "@/lib/page";
import { cn } from "@/lib/utils";

export const metadata = { title: "Nhân viên" };

/** What each staff role may do — read from the same capability matrix the server uses for UI gating. */
const ABILITIES: Array<{ cap: Capability; label: string }> = [
  { cap: "utility.record", label: "Ghi điện nước" },
  { cap: "maintenance.manage", label: "Xử lý sửa chữa" },
  { cap: "tenant.manage", label: "Thêm, sửa khách thuê" },
  { cap: "contract.manage", label: "Lập hợp đồng" },
  { cap: "invoice.manage", label: "Lập, phát hành hóa đơn" },
  { cap: "payment.record", label: "Ghi nhận thu tiền" },
  { cap: "report.view", label: "Xem báo cáo" },
  { cap: "employee.manage", label: "Quản lý nhân viên" },
];

const ROLE_LOOK = {
  MANAGER: { icon: ClipboardList, tone: "sky" as const, ring: "ring-info/25" },
  STAFF: { icon: Wrench, tone: "teal" as const, ring: "ring-brand/25" },
};

export default async function EmployeesPage() {
  const { ds, ownerId } = await ownerContext("employee.manage");
  const [employees, properties, sub, plans] = await Promise.all([
    ds.listEmployees(ownerId),
    ds.listProperties(ownerId),
    ds.getOwnerSubscription(ownerId),
    ds.listSubscriptionPlans(),
  ]);
  // same rule as the database: the live plan, otherwise the free one; locked employees do not count
  const plan = sub?.plan ?? plans.find((p) => p.code === "free");
  const limit = plan?.max_employees ?? null;
  const full = limit !== null && employees.filter((e) => e.status !== "disabled").length >= limit;
  const inviteBtn = !properties.length ? null : full ? (
    <Button disabled aria-describedby="invite-limit">
      Mời nhân viên
    </Button>
  ) : (
    <InviteEmployeeDialog properties={properties.map((p) => ({ id: p.id, name: p.name }))} />
  );
  const invited = employees.filter((e) => e.status === "invited").length;
  return (
    <>
      <PageHeader
        title="Nhân viên"
        eyebrow={employees.length ? `${employees.length} người${invited ? ` · ${invited} lời mời đang chờ` : ""}` : undefined}
        actions={
          <>
            <Link href="/dashboard/employees/activity" className={buttonVariants({ variant: "outline" })}>
              <ScrollText aria-hidden /> Ai đã làm gì
            </Link>
            {inviteBtn}
          </>
        }
      />
      {full && properties.length ? (
        <p id="invite-limit" className="-mt-3 mb-4 text-[15px] text-muted-foreground-subtle">
          {limit === 0 ? `Gói ${plan?.name} chưa gồm nhân viên.` : `Gói ${plan?.name} cho tối đa ${limit} nhân viên và bạn đã dùng hết.`}{" "}
          <Link href="/dashboard/subscription" className="font-bold text-secondary hover:underline">
            Xem các gói
          </Link>
        </p>
      ) : null}
      <div className="grid gap-5 lg:grid-cols-3">
        <div className="lg:col-span-2">
          {employees.length === 0 ? (
            <Card>
              <EmptyState
                icon={UserCog}
                title="Chưa có nhân viên"
                description={properties.length ? "Mời quản lý hoặc nhân viên để chia việc ghi điện nước, sửa chữa." : "Tạo khu trọ trước, rồi mời nhân viên phụ trách khu đó."}
                action={inviteBtn}
              />
            </Card>
          ) : (
            <Stagger as="ul" className="grid gap-3 sm:grid-cols-2" aria-label="Danh sách nhân viên">
              {employees.map((e) => {
                const look = ROLE_LOOK[e.role === "MANAGER" ? "MANAGER" : "STAFF"];
                return (
                  <li key={e.id}>
                    <Card interactive className={cn("flex h-full flex-col gap-3 p-4", e.status === "disabled" && "opacity-70")}>
                      <div className="flex items-start gap-3">
                        <span className="relative">
                          <Avatar name={e.full_name} className={cn("size-12 text-[15px] ring-2", look.ring)} />
                          <span className="absolute -bottom-1 -right-1">
                            <IconTile icon={look.icon} tone={look.tone} size="sm" className="size-6 rounded-md ring-2 ring-surface [&_svg]:size-3.5" />
                          </span>
                        </span>
                        <div className="min-w-0 flex-1">
                          <h2 className="truncate text-[17px] font-semibold">{e.full_name}</h2>
                          <p className="flex items-center gap-1 truncate text-[13px] text-muted-foreground-subtle">
                            <Mail className="size-3.5 shrink-0" aria-hidden /> {e.email}
                          </p>
                          {e.phone ? (
                            <a href={`tel:${e.phone}`} className="inline-flex min-h-6 items-center gap-1 text-[13px] font-medium text-secondary hover:underline">
                              <Phone className="size-3.5 shrink-0" aria-hidden /> {e.phone}
                            </a>
                          ) : null}
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className={cn("rounded-full px-2.5 py-0.5 text-[13px] font-bold", e.role === "MANAGER" ? "bg-info-soft text-info-strong" : "bg-brand-soft text-brand-strong")}>
                          {ROLE_LABEL[e.role]}
                        </span>
                        <StatusBadge status={e.status} map={EMPLOYEE_STATUS} />
                      </div>
                      <div>
                        <p className="mb-1.5 text-[13px] font-medium text-muted-foreground-subtle">Phụ trách</p>
                        {e.role === "MANAGER" ? (
                          <p className="text-[13px] text-muted-foreground-subtle">Mọi khu trọ</p>
                        ) : e.assignments.length ? (
                          <ul className="flex flex-wrap gap-1.5">
                            {e.assignments.map((a) => (
                              <li key={a.propertyId + (a.buildingName ?? "")} className="inline-flex items-center gap-1 rounded-lg bg-surface-muted px-2 py-1 text-[13px] font-medium">
                                <Building2 className="size-3.5 text-muted-foreground-subtle" aria-hidden />
                                {a.propertyName}
                                {a.buildingName ? ` · ${a.buildingName}` : ""}
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <p className="text-[13px] font-semibold text-warning-strong">Chưa giao khu nào nên chưa thấy phòng. Bấm Sửa để giao.</p>
                        )}
                      </div>
                      {e.status === "disabled" ? (
                        <p className="flex items-start gap-1.5 rounded-xl bg-surface-muted px-3 py-2 text-[13px] text-muted-foreground-subtle">
                          <Lock className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                          <span>
                            Đã khóa{e.disabled_at ? ` từ ${formatDate(e.disabled_at)}` : ""}
                            {e.disabled_reason ? ` · ${e.disabled_reason}` : ""}
                          </span>
                        </p>
                      ) : null}
                      <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
                        <p className="flex items-center gap-1.5 text-[13px] text-muted-foreground-subtle">
                          <CalendarCheck className="size-4" aria-hidden />
                          {e.joined_at ? `Tham gia ${formatDate(e.joined_at)}` : "Chưa nhận lời mời"}
                        </p>
                        <span className="flex flex-wrap justify-end gap-1">
                          {e.status === "invited" && e.user_id === null ? (
                            <InviteLinkDialog target={{ employeeId: e.id, fullName: e.full_name, email: e.email, role: e.role === "MANAGER" ? "MANAGER" : "STAFF" }} />
                          ) : null}
                          <EditEmployeeDialog
                            properties={properties.map((p) => ({ id: p.id, name: p.name }))}
                            employee={{ employeeId: e.id, fullName: e.full_name, phone: e.phone, role: e.role === "MANAGER" ? "MANAGER" : "STAFF", propertyIds: [...new Set(e.assignments.map((a) => a.propertyId))], joinedEmail: e.user_id ? e.email : undefined }}
                          />
                          {e.user_id === null && e.joined_at === null ? (
                            <CancelInviteButton employeeId={e.id} name={e.full_name} />
                          ) : (
                            <EmployeeLockButton employeeId={e.id} name={e.full_name} locked={e.status === "disabled"} />
                          )}
                        </span>
                      </div>
                    </Card>
                  </li>
                );
              })}
            </Stagger>
          )}
        </div>

        {/* Role matrix: what each role can do (UI gating mirror; the server + RLS enforce it) */}
        <Card className="lg:self-start">
          <CardHeader>
            <CardTitle>
              <IconTile icon={UserCog} tone="navy" size="sm" /> Quyền theo vai trò
            </CardTitle>
          </CardHeader>
          <div className="px-3 pb-4 pt-2">
            <table className="w-full text-[14px]">
              <caption className="sr-only">Quyền của quản lý và nhân viên</caption>
              <thead>
                <tr className="text-[13px] text-muted-foreground-subtle">
                  <th scope="col" className="px-2 py-2 text-left font-medium">Việc</th>
                  <th scope="col" className="px-2 py-2 text-center font-semibold text-info-strong">{ROLE_LABEL.MANAGER}</th>
                  <th scope="col" className="px-2 py-2 text-center font-semibold text-brand-strong">{ROLE_LABEL.STAFF}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {ABILITIES.map((a) => (
                  <tr key={a.cap}>
                    <th scope="row" className="px-2 py-2.5 text-left font-medium">{a.label}</th>
                    {(["MANAGER", "STAFF"] as const).map((r) => {
                      const ok = ROLE_CAPABILITIES[r].includes(a.cap);
                      return (
                        <td key={r} className="px-2 py-2.5 text-center">
                          {ok ? (
                            <Check className={cn("mx-auto size-[18px]", r === "MANAGER" ? "text-info-strong" : "text-brand-strong")} aria-label="Được phép" />
                          ) : (
                            <Minus className="mx-auto size-[18px] text-muted-foreground" aria-label="Không" />
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
    </>
  );
}
