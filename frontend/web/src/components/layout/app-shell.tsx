"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Dialog as D, Popover as P } from "radix-ui";
import {
  Activity, ArrowLeftRight, BadgeCheck, Bell, Building2, CalendarCheck, ChartColumn, Check, ChevronRight, DoorOpen, Ellipsis, Eye, FileSignature, Gauge,
  House, LayoutDashboard, LogOut, MapPinned, MessageSquare, Moon, ReceiptText, ScrollText, Settings, ShieldCheck,
  Sun, UserCog, UserRound, Users, Wallet, Wrench, X,
} from "lucide-react";
import { toast } from "sonner";
import { formatRelative } from "@smarthost/shared";
import { cn } from "@/lib/utils";
import { Avatar } from "@/components/ui/avatar";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { EmptyState, ErrorState, ForbiddenState } from "@/components/ui/states";
import { PageSkeleton } from "@/components/ui/skeleton";
import { PillIndicator, usePill } from "@/components/motion/pill";
import { safeAction } from "@/lib/safe-action";
import { signOutAction } from "@/lib/server/auth-actions";
import { switchWorkplaceAction } from "@/lib/server/workplace-actions";
import { markNotificationReadAction } from "@/lib/server/portal-actions";
import { PushToggle } from "@/components/shared/push-toggle";
import { prefersReducedMotion } from "@/lib/motion";
import type { NavItem } from "./nav";
import { LiveRefresh } from "./live-refresh";
import { Logo } from "./logo";
import { Button, buttonVariants } from "@/components/ui/button";

const ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  Activity, BadgeCheck, Bell, Building2, CalendarCheck, ChartColumn, DoorOpen, FileSignature, Gauge, House, LayoutDashboard, MapPinned,
  MessageSquare, ReceiptText, ScrollText, Settings, ShieldCheck, UserCog, UserRound, Users, Wallet, Wrench,
};

export interface ShellNotification {
  id: string;
  title: string;
  body: string;
  createdAt: string;
  read: boolean;
  /** page this notification opens */
  href?: string | null;
}

interface ShellProps {
  areaLabel: string;
  nav: NavItem[];
  user: { fullName: string; email: string | null; roleLabel: string };
  demo: boolean;
  notifications?: ShellNotification[];
  /** "Xem tất cả" target for the bell (tenant portal) */
  notificationsHref?: string;
  /** the other area of someone who is both staff and renter */
  switchTo?: { href: string; label: string };
  /** where this person edits their own details */
  accountHref?: string;
  /** employee of several landlords: where they can work */
  workplaces?: Array<{ ownerId: string; ownerName: string; roleLabel: string; current: boolean; locked: boolean }>;
  children: React.ReactNode;
}

function isActive(pathname: string, href: string, rootHref: string) {
  return href === rootHref ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);
}

// ───────────────────────── demo: preview the four standard states on any screen ─────────────────────────

type Preview = "none" | "loading" | "empty" | "error" | "forbidden";
const PREVIEWS: Array<{ value: Preview; label: string }> = [
  { value: "none", label: "Bình thường" },
  { value: "loading", label: "Đang tải" },
  { value: "empty", label: "Trống" },
  { value: "error", label: "Lỗi" },
  { value: "forbidden", label: "Không có quyền" },
];
const PreviewContext = React.createContext<{ preview: Preview; setPreview: (p: Preview) => void }>({ preview: "none", setPreview: () => {} });

function PreviewView({ preview, onReset }: { preview: Exclude<Preview, "none">; onReset: () => void }) {
  if (preview === "loading") return <PageSkeleton />;
  if (preview === "empty")
    return (
      <EmptyState
        title="Chưa có dữ liệu ở đây"
        description="Khi bạn thêm mục đầu tiên, nó sẽ hiện ở màn hình này."
        action={
          <Button type="button" onClick={onReset} className="px-5">
            Thêm mục đầu tiên
          </Button>
        }
      />
    );
  if (preview === "error") return <ErrorState onRetry={onReset} />;
  return <ForbiddenState />;
}

// ───────────────────────── top bar pieces ─────────────────────────

function ThemeToggle() {
  const toggle = (e: React.MouseEvent<HTMLButtonElement>) => {
    const root = document.documentElement;
    const apply = () => {
      const dark = root.classList.toggle("dark");
      try {
        localStorage.setItem("sh-theme", dark ? "dark" : "light");
      } catch {}
    };
    // Circular reveal from the toggle (View Transitions API); fallback = instant swap.
    if (!document.startViewTransition || prefersReducedMotion()) return apply();
    const r = e.currentTarget.getBoundingClientRect();
    root.style.setProperty("--reveal-x", `${r.left + r.width / 2}px`);
    root.style.setProperty("--reveal-y", `${r.top + r.height / 2}px`);
    root.classList.add("theme-reveal");
    const t = document.startViewTransition(apply);
    t.finished.finally(() => root.classList.remove("theme-reveal"));
  };
  return (
    <button
      type="button"
      onClick={toggle}
      className={cn(buttonVariants({ variant: "ghost", size: "icon" }), "text-muted-foreground-subtle [&_svg]:size-[18px]")}
      aria-label="Đổi giao diện sáng/tối"
    >
      <Sun className="hidden size-[18px] dark:block" />
      <Moon className="size-[18px] dark:hidden" />
    </button>
  );
}

function NotificationBell({ items, href }: { items: ShellNotification[]; href?: string }) {
  const [readIds, setReadIds] = React.useState<Set<string>>(new Set());
  const unread = items.filter((n) => !n.read && !readIds.has(n.id)).length;

  /** Optimistic: hide the dots at once, persist per notification (RLS scopes to the recipient), roll back on real errors. */
  const markRead = (wanted: string[]) => {
    const ids = items.filter((n) => wanted.includes(n.id) && !n.read && !readIds.has(n.id)).map((n) => n.id);
    if (!ids.length) return;
    setReadIds((prev) => new Set([...prev, ...ids]));
    void Promise.all(ids.map((notificationId) => safeAction(markNotificationReadAction({ notificationId })))).then((results) => {
      // Demo mode refuses writes (DEMO_READ_ONLY): keep the local "read" state, no error toast.
      const failed = ids.filter((_, i) => {
        const r = results[i];
        return r && !r.ok && r.error.code !== "DEMO_READ_ONLY";
      });
      if (!failed.length) return;
      setReadIds((prev) => {
        const next = new Set(prev);
        for (const id of failed) next.delete(id);
        return next;
      });
      toast.error("Không thể đánh dấu đã đọc. Vui lòng thử lại.");
    });
  };

  return (
    <P.Root>
      <P.Trigger
        className={cn(buttonVariants({ variant: "ghost", size: "icon" }), "text-muted-foreground-subtle [&_svg]:size-[18px]")}
        aria-label={unread ? `Thông báo, ${unread} chưa đọc` : "Thông báo"}
      >
        <Bell className="size-[18px]" />
        {unread ? (
          <span className="absolute right-1.5 top-1.5 grid min-w-[18px] animate-pop-in place-items-center rounded-full bg-danger px-1 text-[11px] font-bold leading-[18px] text-danger-foreground ring-2 ring-background">
            {unread > 9 ? "9+" : unread}
          </span>
        ) : null}
      </P.Trigger>
      <P.Portal>
        <P.Content align="end" sideOffset={8} className="z-50 w-[min(92vw,380px)] animate-fade-down overflow-hidden rounded-3xl border border-border bg-surface shadow-pop">
          <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-4">
            <p className="font-display text-[17px] font-bold text-primary">Thông báo</p>
            {unread ? (
              <button type="button" onClick={() => markRead(items.map((n) => n.id))} className="rounded-lg px-2 py-1 text-sm font-semibold text-secondary hover:bg-secondary-soft">
                Đánh dấu đã đọc
              </button>
            ) : null}
          </div>
          {items.length === 0 ? (
            <EmptyState compact icon={Bell} title="Chưa có thông báo" />
          ) : (
            <ul className="max-h-[60vh] divide-y divide-border overflow-y-auto">
              {items.map((n) => {
                const isUnread = !n.read && !readIds.has(n.id);
                return (
                  <li key={n.id} className={cn("relative flex gap-3 px-5 py-3.5", n.href && "hover:bg-surface-muted", isUnread && "bg-brand-soft/60")}>
                    <span className={cn("mt-1.5 size-2.5 shrink-0 rounded-full", isUnread ? "bg-brand" : "bg-border-strong")} aria-hidden />
                    <div className="min-w-0">
                      {n.href ? (
                        <P.Close asChild>
                          <Link href={n.href} onClick={() => markRead([n.id])} className="text-[15px] font-semibold text-foreground after:absolute after:inset-0">
                            {n.title}
                          </Link>
                        </P.Close>
                      ) : (
                        <p className="text-[15px] font-semibold text-foreground">{n.title}</p>
                      )}
                      <p className="mt-0.5 line-clamp-2 text-sm text-muted-foreground">{n.body}</p>
                      <p className="mt-1 text-[13px] text-muted-foreground">{formatRelative(n.createdAt)}</p>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          <PushToggle className="border-t border-border" />
          {href ? (
            <Link href={href} className="flex items-center justify-center gap-1 border-t border-border px-5 py-3 text-sm font-semibold text-secondary hover:bg-surface-muted">
              Xem tất cả <ChevronRight className="size-4" aria-hidden />
            </Link>
          ) : null}
        </P.Content>
      </P.Portal>
    </P.Root>
  );
}

function AccountMenu({ user, switchTo, workplaces, accountHref }: Pick<ShellProps, "user" | "switchTo" | "workplaces" | "accountHref">) {
  // Called from onSelect, not from a <form> inside the item: choosing an item closes the menu, which removes the form
  // before the browser submits it (a mouse click then did nothing).
  const [pending, start] = React.useTransition();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger className="motion-press flex min-h-11 items-center gap-2.5 rounded-2xl py-1 pl-1 pr-2 hover:bg-surface hover:shadow-card">
        <Avatar name={user.fullName} />
        <span className="sr-only sm:hidden">{user.fullName}</span>
        <span className="hidden text-left sm:block">
          <span className="block text-sm font-semibold leading-tight">{user.fullName}</span>
          <span className="block text-xs leading-tight text-muted-foreground">{user.roleLabel}</span>
        </span>
        <span className="sr-only">— menu tài khoản</span>
      </DropdownMenuTrigger>
      <DropdownMenuContent>
        <DropdownMenuLabel>{user.email ?? user.fullName}</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {workplaces?.length ? (
          <>
            <DropdownMenuLabel>Nơi làm việc</DropdownMenuLabel>
            {workplaces.map((w) => (
              <DropdownMenuItem
                key={w.ownerId}
                disabled={pending || w.locked || w.current}
                aria-current={w.current ? "true" : undefined}
                className="data-[disabled]:opacity-100"
                onSelect={() => start(() => switchWorkplaceAction(w.ownerId))}
              >
                {w.current ? <Check className="text-success-strong!" /> : <Building2 />}
                <span className="min-w-0">
                  <span className="block max-w-56 truncate font-semibold">{w.ownerName}</span>
                  <span className="block text-[13px] text-muted-foreground-subtle">
                    {w.roleLabel}
                    {w.current ? " · đang mở" : w.locked ? " · tài khoản chủ nhà đang bị khóa" : ""}
                  </span>
                </span>
              </DropdownMenuItem>
            ))}
            <DropdownMenuSeparator />
          </>
        ) : null}
        {accountHref ? (
          <DropdownMenuItem asChild>
            <Link href={accountHref}>
              <UserRound /> Tài khoản của tôi
            </Link>
          </DropdownMenuItem>
        ) : null}
        {switchTo ? (
          <DropdownMenuItem asChild>
            <Link href={switchTo.href}>
              <ArrowLeftRight /> {switchTo.label}
            </Link>
          </DropdownMenuItem>
        ) : null}
        <DropdownMenuItem disabled={pending} onSelect={() => start(() => signOutAction())}>
          <LogOut /> Đăng xuất
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

// ───────────────────────── navigation ─────────────────────────

/** Desktop (≥1024px): warm frosted-glass sidebar (the page canvas reads through it), grouped by job, with a mint sliding pill on the active section. */
function SideNav({ areaLabel, nav, demo }: { areaLabel: string; nav: NavItem[]; demo: boolean }) {
  const pathname = usePathname();
  const root = nav[0]?.href ?? "/";
  const listRef = React.useRef<HTMLElement>(null);
  const box = usePill(listRef, '[aria-current="page"]', [pathname]);
  const groups: Array<{ name: string | undefined; items: NavItem[] }> = [];
  for (const item of nav) {
    const last = groups.at(-1);
    if (last && last.name === item.group) last.items.push(item);
    else groups.push({ name: item.group, items: [item] });
  }
  return (
    <aside className={cn("surface-glass fixed bottom-0 left-0 z-20 hidden w-[256px] flex-col border-r lg:flex", demo ? "top-9" : "top-0")}>
      <div className="flex h-16 shrink-0 items-center px-5">
        <Logo />
      </div>
      <nav ref={listRef} aria-label={areaLabel} className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pb-3">
        <PillIndicator box={box} className="rounded-xl bg-nav-active ring-1 ring-inset ring-nav-pill/15 before:absolute before:left-0 before:top-1/2 before:h-5 before:w-1 before:-translate-y-1/2 before:rounded-full before:bg-nav-pill before:content-['']" />
        {groups.map((g, gi) => (
          // 15 owner items + 3 group labels must fit a 1440×900 screen with the demo banner (40px rows, 16px group gaps);
          // the list still scrolls if a shorter window cuts it
          <div key={g.name ?? gi} className={gi ? "mt-4" : "mt-1"}>
            {g.name ? <p className="mb-1 px-3 text-[13px] font-semibold text-nav-muted">{g.name}</p> : null}
            <ul className="space-y-0.5">
              {g.items.map((item) => {
                const Icon = ICONS[item.icon] ?? LayoutDashboard;
                const active = isActive(pathname, item.href, root);
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      aria-current={active ? "page" : undefined}
                      className={cn(
                        "group relative z-10 flex min-h-10 items-center gap-3 rounded-xl px-3 text-[15px] transition-colors",
                        active ? "font-semibold text-nav" : "font-medium text-nav-foreground hover:bg-nav-hover hover:text-nav",
                      )}
                    >
                      <Icon className={cn("size-5 shrink-0 transition-transform duration-200 group-hover:scale-110", active ? "text-nav-pill" : "text-nav-muted")} />
                      {item.label}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>
    </aside>
  );
}

/** Phones and tablets (<1024px): bottom tab bar with a soft pill behind the active tab; "Thêm" opens a sheet. */
function BottomTabs({ areaLabel, nav }: { areaLabel: string; nav: NavItem[] }) {
  const pathname = usePathname();
  const [open, setOpen] = React.useState(false);
  const root = nav[0]?.href ?? "/";
  const primary = nav.filter((i) => i.primary).slice(0, 4);
  const more = nav.filter((i) => !primary.includes(i));
  const moreActive = more.some((i) => isActive(pathname, i.href, root));
  const listRef = React.useRef<HTMLUListElement>(null);
  const box = usePill(listRef, '[data-active="true"] [data-pill]', [pathname, moreActive]);
  const tabCls = (active: boolean) =>
    cn(
      "flex min-h-16 flex-1 flex-col items-center justify-center gap-1 px-1 text-[12px] leading-tight transition-colors",
      active ? "font-bold text-secondary-hover" : "font-medium text-muted-foreground-subtle active:text-foreground",
    );
  const pillCls = "relative z-10 grid h-8 w-14 place-items-center rounded-full";
  return (
    <nav aria-label={areaLabel} className="surface-glass fixed inset-x-0 bottom-0 z-30 border-t pb-[env(safe-area-inset-bottom)] lg:hidden">
      <ul ref={listRef} className="relative mx-auto flex max-w-xl">
        <PillIndicator box={box} className="rounded-full bg-brand-soft ring-1 ring-inset ring-brand/20" />
        {primary.map((item) => {
          const Icon = ICONS[item.icon] ?? LayoutDashboard;
          const active = isActive(pathname, item.href, root);
          return (
            <li key={item.href} className="flex flex-1" data-active={active}>
              <Link href={item.href} aria-current={active ? "page" : undefined} className={tabCls(active)}>
                <span data-pill className={pillCls}>
                  <Icon className="size-5" aria-hidden />
                </span>
                <span className="text-center">{item.label}</span>
              </Link>
            </li>
          );
        })}
        {more.length ? (
          <li className="flex flex-1" data-active={moreActive}>
            <D.Root open={open} onOpenChange={setOpen}>
              <D.Trigger className={tabCls(moreActive)}>
                <span data-pill className={pillCls}>
                  <Ellipsis className="size-5" aria-hidden />
                </span>
                <span>Thêm</span>
              </D.Trigger>
              <D.Portal>
                <D.Overlay className="fixed inset-0 z-40 animate-fade-in bg-overlay" />
                <D.Content className="fixed inset-x-0 bottom-0 z-50 max-h-[80dvh] animate-fade-up overflow-y-auto rounded-t-3xl border-t border-border bg-surface pb-[env(safe-area-inset-bottom)] shadow-pop">
                  <div className="mx-auto mt-2 h-1.5 w-10 rounded-full bg-border-strong" aria-hidden />
                  <div className="flex items-center justify-between px-5 py-3">
                    <D.Title className="font-display text-lg font-bold text-primary">Thêm</D.Title>
                    <D.Description className="sr-only">{areaLabel}</D.Description>
                    <D.Close className="inline-flex size-11 items-center justify-center rounded-xl text-muted-foreground hover:bg-surface-muted" aria-label="Đóng menu">
                      <X className="size-5" />
                    </D.Close>
                  </div>
                  <ul className="grid grid-cols-3 gap-2 px-4 pb-5">
                    {more.map((item) => {
                      const Icon = ICONS[item.icon] ?? LayoutDashboard;
                      const active = isActive(pathname, item.href, root);
                      return (
                        <li key={item.href}>
                          <Link
                            href={item.href}
                            onClick={() => setOpen(false)}
                            aria-current={active ? "page" : undefined}
                            className={cn(
                              "motion-press flex min-h-24 flex-col items-center justify-center gap-2 rounded-2xl border px-2 text-center text-[13px] font-semibold",
                              active ? "border-brand/40 bg-brand-soft text-brand-strong" : "border-border bg-surface text-foreground active:bg-surface-muted",
                            )}
                          >
                            <span className={cn("grid size-10 place-items-center rounded-xl", active ? "bg-brand text-brand-foreground" : "bg-surface-muted text-muted-foreground-subtle")}>
                              <Icon className="size-5" aria-hidden />
                            </span>
                            {item.label}
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                </D.Content>
              </D.Portal>
            </D.Root>
          </li>
        ) : null}
      </ul>
    </nav>
  );
}

// ───────────────────────── shell ─────────────────────────

export function AppShell({ areaLabel, nav, user, demo, notifications = [], notificationsHref, switchTo, workplaces, accountHref, children }: ShellProps) {
  const [preview, setPreview] = React.useState<Preview>("none");
  const pathname = usePathname();
  const current = nav.find((i) => isActive(pathname, i.href, nav[0]?.href ?? "/"));
  return (
    <PreviewContext.Provider value={{ preview, setPreview }}>
      <div className="relative isolate min-h-dvh">
        <a href="#main" className="sr-only z-50 rounded-lg bg-surface px-4 py-2 focus:not-sr-only focus:fixed focus:left-2 focus:top-2">
          Bỏ qua điều hướng
        </a>
        {demo ? <DemoBanner withPreview /> : <LiveRefresh />}
        <SideNav areaLabel={areaLabel} nav={nav} demo={demo} />
        <div className="lg:pl-[256px]">
          <header className={cn("surface-glass sticky z-20 border-b", demo ? "top-9" : "top-0")}>
            <div className="mx-auto flex h-16 max-w-[1200px] items-center gap-3 px-4 sm:px-6 lg:px-8">
              <div className="lg:hidden">
                <Logo />
              </div>
              {current ? <p className="hidden text-sm font-semibold text-muted-foreground-subtle lg:block">{areaLabel} · {current.label}</p> : null}
              <div className="ml-auto flex items-center gap-1">
                <NotificationBell items={notifications} href={notificationsHref} />
                <ThemeToggle />
                <AccountMenu user={user} switchTo={switchTo} workplaces={workplaces} accountHref={accountHref} />
              </div>
            </div>
          </header>
          <main id="main" className="mx-auto w-full min-w-0 max-w-[1200px] px-4 pb-28 pt-4 sm:px-6 lg:px-8 lg:pb-12 lg:pt-2">
            {preview === "none" ? children : <PreviewView preview={preview} onReset={() => setPreview("none")} />}
          </main>
        </div>
        <BottomTabs areaLabel={areaLabel} nav={nav} />
      </div>
    </PreviewContext.Provider>
  );
}

/** Slim "Dữ liệu mẫu" banner. Inside the app shell it carries the state preview switch (demo only). */
export function DemoBanner({ withPreview = false }: { withPreview?: boolean }) {
  const { preview, setPreview } = React.useContext(PreviewContext);
  return (
    <div role="status" className="sticky top-0 z-40 flex h-9 items-center justify-center gap-3 bg-warning-strong px-3 text-[13px] font-semibold text-on-strong">
      <span className="truncate">
        Dữ liệu mẫu<span className="hidden sm:inline"> · mọi thao tác ghi đều bị từ chối</span>
      </span>
      {withPreview ? (
        <label className="flex items-center gap-1.5">
          <Eye className="size-4" aria-hidden />
          <span className="sr-only sm:not-sr-only">Xem thử:</span>
          <select
            value={preview}
            onChange={(e) => setPreview(e.target.value as Preview)}
            className="h-7 cursor-pointer rounded-lg border border-transparent bg-surface px-2 text-[13px] font-semibold text-foreground outline-none focus-visible:ring-2 focus-visible:ring-on-strong"
            aria-label="Xem thử trạng thái màn hình"
          >
            {PREVIEWS.map((p) => (
              <option key={p.value} value={p.value} className="text-foreground">
                {p.label}
              </option>
            ))}
          </select>
        </label>
      ) : null}
    </div>
  );
}
