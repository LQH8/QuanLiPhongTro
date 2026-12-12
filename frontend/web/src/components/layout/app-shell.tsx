"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Dialog as D, Popover as P } from "radix-ui";
import {
  BadgeCheck, Bell, Building2, CalendarCheck, ChartColumn, ChevronRight, DoorOpen, Ellipsis, Eye, FileSignature, Gauge,
  House, LayoutDashboard, LogOut, MapPinned, MessageSquare, Moon, ReceiptText, ScrollText, Settings, ShieldCheck,
  Sparkles, Sun, UserCog, UserRound, Users, Wallet, Wrench, X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Avatar } from "@/components/ui/avatar";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { EmptyState, ErrorState, ForbiddenState } from "@/components/ui/states";
import { PageSkeleton } from "@/components/ui/skeleton";
import { PillIndicator, usePill } from "@/components/motion/pill";
import { signOutAction } from "@/lib/server/auth-actions";
import { prefersReducedMotion } from "@/lib/motion";
import type { NavItem } from "./nav";
import { Logo } from "./logo";

const ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  BadgeCheck, Bell, Building2, CalendarCheck, ChartColumn, DoorOpen, FileSignature, Gauge, House, LayoutDashboard, MapPinned,
  MessageSquare, ReceiptText, ScrollText, Settings, ShieldCheck, UserCog, UserRound, Users, Wallet, Wrench,
};

export interface ShellNotification {
  id: string;
  title: string;
  body: string;
  createdAt: string;
  read: boolean;
}

interface ShellProps {
  areaLabel: string;
  nav: NavItem[];
  user: { fullName: string; email: string | null; roleLabel: string };
  demo: boolean;
  notifications?: ShellNotification[];
  /** "Xem tất cả" target for the bell (tenant portal) */
  notificationsHref?: string;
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
          <button type="button" onClick={onReset} className="motion-press inline-flex h-11 items-center rounded-xl bg-secondary px-5 font-semibold text-secondary-foreground shadow-button">
            Thêm mục đầu tiên
          </button>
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
      className="motion-press inline-flex size-11 items-center justify-center rounded-xl text-muted-foreground-subtle hover:bg-surface hover:text-foreground hover:shadow-card sm:size-10"
      aria-label="Đổi giao diện sáng/tối"
    >
      <Sun className="hidden size-[18px] dark:block" />
      <Moon className="size-[18px] dark:hidden" />
    </button>
  );
}

function timeAgo(iso: string) {
  const mins = Math.max(1, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (mins < 60) return `${mins} phút trước`;
  const h = Math.round(mins / 60);
  if (h < 24) return `${h} giờ trước`;
  return `${Math.round(h / 24)} ngày trước`;
}

function NotificationBell({ items, href }: { items: ShellNotification[]; href?: string }) {
  const [readIds, setReadIds] = React.useState<Set<string>>(new Set());
  const unread = items.filter((n) => !n.read && !readIds.has(n.id)).length;
  return (
    <P.Root>
      <P.Trigger
        className="motion-press relative inline-flex size-11 items-center justify-center rounded-xl text-muted-foreground-subtle hover:bg-surface hover:text-foreground hover:shadow-card sm:size-10"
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
              <button type="button" onClick={() => setReadIds(new Set(items.map((i) => i.id)))} className="rounded-lg px-2 py-1 text-sm font-semibold text-secondary hover:bg-secondary-soft">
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
                  <li key={n.id} className={cn("flex gap-3 px-5 py-3.5", isUnread && "bg-brand-soft/60")}>
                    <span className={cn("mt-1.5 size-2.5 shrink-0 rounded-full", isUnread ? "bg-brand" : "bg-border-strong")} aria-hidden />
                    <div className="min-w-0">
                      <p className="text-[15px] font-semibold text-foreground">{n.title}</p>
                      <p className="mt-0.5 line-clamp-2 text-sm text-muted-foreground">{n.body}</p>
                      <p className="mt-1 text-[13px] text-muted-foreground">{timeAgo(n.createdAt)}</p>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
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

function AccountMenu({ user }: { user: ShellProps["user"] }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger className="motion-press flex min-h-11 items-center gap-2.5 rounded-2xl py-1 pl-1 pr-2 hover:bg-surface hover:shadow-card" aria-label="Tài khoản">
        <Avatar name={user.fullName} />
        <span className="hidden text-left sm:block">
          <span className="block text-sm font-semibold leading-tight">{user.fullName}</span>
          <span className="block text-xs leading-tight text-muted-foreground">{user.roleLabel}</span>
        </span>
      </DropdownMenuTrigger>
      <DropdownMenuContent>
        <DropdownMenuLabel>{user.email ?? user.fullName}</DropdownMenuLabel>
        <DropdownMenuSeparator />
        <form action={signOutAction}>
          <DropdownMenuItem asChild>
            <button type="submit" className="w-full">
              <LogOut /> Đăng xuất
            </button>
          </DropdownMenuItem>
        </form>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

// ───────────────────────── navigation ─────────────────────────

/** Desktop (≥1024px): deep-pine sidebar, grouped by job, with a mint sliding pill on the active section. */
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
  const ai = nav.find((i) => i.href.endsWith("/ai") || i.href.endsWith("/assistant"));
  return (
    <aside className={cn("fixed bottom-0 left-0 z-20 hidden w-[256px] flex-col bg-sidebar lg:flex", demo ? "top-9" : "top-0")}>
      <div className="flex h-16 shrink-0 items-center px-5">
        <Logo inverted />
      </div>
      <nav ref={listRef} aria-label={areaLabel} className="relative flex-1 overflow-y-auto px-3 pb-4">
        <PillIndicator box={box} className="rounded-xl bg-sidebar-active before:absolute before:left-0 before:top-1/2 before:h-5 before:w-1 before:-translate-y-1/2 before:rounded-full before:bg-sidebar-pill before:content-['']" />
        {groups.map((g, gi) => (
          <div key={g.name ?? gi} className={gi ? "mt-5" : "mt-1"}>
            {g.name ? <p className="mb-1 px-3 text-[13px] font-semibold text-sidebar-muted">{g.name}</p> : null}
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
                        "group relative z-10 flex min-h-11 items-center gap-3 rounded-xl px-3 text-[15px] transition-colors",
                        active ? "font-semibold text-sidebar-strong" : "font-medium text-sidebar-foreground hover:bg-sidebar-hover hover:text-sidebar-strong",
                      )}
                    >
                      <Icon className={cn("size-5 shrink-0 transition-transform duration-200 group-hover:scale-110", active ? "text-sidebar-pill" : "text-sidebar-muted")} />
                      {item.label}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>
      {ai && !isActive(pathname, ai.href, root) ? (
        <div className="p-3">
          <Link href={ai.href} className="motion-press group flex items-center gap-3 rounded-2xl bg-sidebar-hover p-3 text-sidebar-strong ring-1 ring-inset ring-sidebar-pill/25 hover:ring-sidebar-pill/60">
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-sidebar-pill text-primary">
              <Sparkles className="size-5" aria-hidden />
            </span>
            <span className="min-w-0">
              <span className="block text-sm font-bold">{ai.label}</span>
              <span className="block text-[13px] text-sidebar-foreground">Hỏi bằng lời thường</span>
            </span>
          </Link>
        </div>
      ) : null}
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
    <nav aria-label={areaLabel} className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden">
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
              <D.Trigger className={tabCls(moreActive)} aria-label="Mở menu">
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

export function AppShell({ areaLabel, nav, user, demo, notifications = [], notificationsHref, children }: ShellProps) {
  const [preview, setPreview] = React.useState<Preview>("none");
  const pathname = usePathname();
  const current = nav.find((i) => isActive(pathname, i.href, nav[0]?.href ?? "/"));
  return (
    <PreviewContext.Provider value={{ preview, setPreview }}>
      <div className="min-h-dvh">
        <a href="#main" className="sr-only z-50 rounded-lg bg-surface px-4 py-2 focus:not-sr-only focus:fixed focus:left-2 focus:top-2">
          Bỏ qua điều hướng
        </a>
        {demo ? <DemoBanner withPreview /> : null}
        <SideNav areaLabel={areaLabel} nav={nav} demo={demo} />
        <div className="lg:pl-[256px]">
          <header className={cn("sticky z-20 border-b border-border bg-surface/90 backdrop-blur lg:border-transparent lg:bg-background/85", demo ? "top-9" : "top-0")}>
            <div className="mx-auto flex h-16 max-w-[1200px] items-center gap-3 px-4 sm:px-6 lg:px-8">
              <div className="lg:hidden">
                <Logo />
              </div>
              {current ? <p className="hidden text-sm font-semibold text-muted-foreground-subtle lg:block">{areaLabel} · {current.label}</p> : null}
              <div className="ml-auto flex items-center gap-1">
                <NotificationBell items={notifications} href={notificationsHref} />
                <ThemeToggle />
                <AccountMenu user={user} />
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
            className="h-7 cursor-pointer rounded-lg border border-on-strong/30 bg-on-strong/15 px-2 text-[13px] font-semibold text-on-strong outline-none focus-visible:ring-2 focus-visible:ring-on-strong"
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
