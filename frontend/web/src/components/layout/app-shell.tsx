"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Dialog as D } from "radix-ui";
import {
  BadgeCheck, Bell, Building2, CalendarCheck, ChartColumn, DoorOpen, Ellipsis, FileSignature, Gauge, House,
  LayoutDashboard, LogOut, MapPinned, MessageSquare, Moon, ReceiptText, ScrollText, Settings, ShieldCheck, Sun, UserCog,
  UserRound, Users, Wallet, Wrench, X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Avatar } from "@/components/ui/avatar";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { signOutAction } from "@/lib/server/auth-actions";
import { prefersReducedMotion } from "@/lib/motion";
import type { NavItem } from "./nav";
import { Logo } from "./logo";

const ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  BadgeCheck, Bell, Building2, CalendarCheck, ChartColumn, DoorOpen, FileSignature, Gauge, House, LayoutDashboard, MapPinned,
  MessageSquare, ReceiptText, ScrollText, Settings, ShieldCheck, UserCog, UserRound, Users, Wallet, Wrench,
};

interface ShellProps {
  areaLabel: string;
  nav: NavItem[];
  user: { fullName: string; email: string | null; roleLabel: string };
  demo: boolean;
  children: React.ReactNode;
}

function isActive(pathname: string, href: string, rootHref: string) {
  return href === rootHref ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);
}

function ThemeToggle() {
  const toggle = (e: React.MouseEvent<HTMLButtonElement>) => {
    const root = document.documentElement;
    const apply = () => {
      const dark = root.classList.toggle("dark");
      try {
        localStorage.setItem("sh-theme", dark ? "dark" : "light");
      } catch {}
    };
    // Circular reveal from the toggle (View Transitions API); fallback = instant swap (CSS fades colors).
    if (!document.startViewTransition || prefersReducedMotion()) return apply();
    const r = e.currentTarget.getBoundingClientRect();
    root.style.setProperty("--reveal-x", `${r.left + r.width / 2}px`);
    root.style.setProperty("--reveal-y", `${r.top + r.height / 2}px`);
    root.classList.add("theme-reveal");
    const t = document.startViewTransition(apply);
    t.finished.finally(() => root.classList.remove("theme-reveal"));
  };
  return (
    <button type="button" onClick={toggle} className="inline-flex size-11 items-center justify-center rounded-lg text-muted-foreground hover:bg-surface-muted hover:text-foreground active:bg-border sm:size-10" aria-label="Đổi giao diện sáng/tối">
      <Sun className="hidden size-[18px] dark:block" />
      <Moon className="size-[18px] dark:hidden" />
    </button>
  );
}

function AccountMenu({ user }: { user: ShellProps["user"] }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger className="flex min-h-11 items-center gap-2.5 rounded-xl py-1 pl-1 pr-2 hover:bg-surface-muted active:bg-border" aria-label="Tài khoản">
        <Avatar name={user.fullName} />
        <span className="hidden text-left sm:block">
          <span className="block text-sm font-medium leading-tight">{user.fullName}</span>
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

/** Desktop (≥1024px): white sidebar, every section with its icon and word, grouped by job. */
function SideNav({ areaLabel, nav, demo }: { areaLabel: string; nav: NavItem[]; demo: boolean }) {
  const pathname = usePathname();
  const root = nav[0]?.href ?? "/";
  const groups: Array<{ name: string | undefined; items: NavItem[] }> = [];
  for (const item of nav) {
    const last = groups.at(-1);
    if (last && last.name === item.group) last.items.push(item);
    else groups.push({ name: item.group, items: [item] });
  }
  return (
    <aside className={cn("fixed bottom-0 left-0 z-20 hidden w-[248px] flex-col border-r border-border bg-surface lg:flex", demo ? "top-9" : "top-0")}>
      <div className="flex h-16 shrink-0 items-center px-5">
        <Logo />
      </div>
      <nav aria-label={areaLabel} className="flex-1 overflow-y-auto px-3 pb-6">
        {groups.map((g, gi) => (
          <div key={g.name ?? gi} className={gi ? "mt-5" : "mt-1"}>
            {g.name ? <p className="mb-1 px-3 text-[13px] font-medium text-muted-foreground">{g.name}</p> : null}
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
                        "flex min-h-11 items-center gap-3 rounded-lg px-3 text-[15px] transition-colors",
                        active ? "bg-secondary-soft font-semibold text-secondary-hover" : "font-medium text-foreground hover:bg-surface-muted",
                      )}
                    >
                      <Icon className={cn("size-5 shrink-0", active ? "text-secondary" : "text-muted-foreground")} />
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

/** Phones and tablets (<1024px): bottom tab bar within thumb reach; "Thêm" opens a sheet with every other section. */
function BottomTabs({ areaLabel, nav }: { areaLabel: string; nav: NavItem[] }) {
  const pathname = usePathname();
  const [open, setOpen] = React.useState(false);
  const root = nav[0]?.href ?? "/";
  const primary = nav.filter((i) => i.primary).slice(0, 4);
  const more = nav.filter((i) => !primary.includes(i));
  const moreActive = more.some((i) => isActive(pathname, i.href, root));
  const tabCls = (active: boolean) =>
    cn(
      "flex min-h-16 flex-1 flex-col items-center justify-center gap-1 px-1 text-[12px] font-medium leading-tight transition-colors",
      active ? "font-semibold text-secondary" : "text-muted-foreground-subtle active:bg-surface-muted",
    );
  return (
    <nav aria-label={areaLabel} className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-surface pb-[env(safe-area-inset-bottom)] lg:hidden">
      <ul className="mx-auto flex max-w-xl">
        {primary.map((item) => {
          const Icon = ICONS[item.icon] ?? LayoutDashboard;
          const active = isActive(pathname, item.href, root);
          return (
            <li key={item.href} className="flex flex-1">
              <Link href={item.href} aria-current={active ? "page" : undefined} className={tabCls(active)}>
                <Icon className="size-5" aria-hidden />
                <span className="text-center">{item.label}</span>
              </Link>
            </li>
          );
        })}
        {more.length ? (
          <li className="flex flex-1">
            <D.Root open={open} onOpenChange={setOpen}>
              <D.Trigger className={tabCls(moreActive)} aria-label="Mở menu">
                <Ellipsis className="size-5" aria-hidden />
                <span>Thêm</span>
              </D.Trigger>
              <D.Portal>
                <D.Overlay className="fixed inset-0 z-40 bg-overlay" />
                <D.Content className="fixed inset-x-0 bottom-0 z-50 max-h-[80dvh] overflow-y-auto rounded-t-2xl border-t border-border bg-surface pb-[env(safe-area-inset-bottom)] shadow-pop">
                  <div className="flex items-center justify-between border-b border-border px-5 py-3">
                    <D.Title className="text-[17px] font-semibold text-foreground">Thêm</D.Title>
                    <D.Description className="sr-only">{areaLabel}</D.Description>
                    <D.Close className="inline-flex size-11 items-center justify-center rounded-lg text-muted-foreground hover:bg-surface-muted" aria-label="Đóng menu">
                      <X className="size-5" />
                    </D.Close>
                  </div>
                  <ul className="divide-y divide-border">
                    {more.map((item) => {
                      const Icon = ICONS[item.icon] ?? LayoutDashboard;
                      const active = isActive(pathname, item.href, root);
                      return (
                        <li key={item.href}>
                          <Link
                            href={item.href}
                            onClick={() => setOpen(false)}
                            aria-current={active ? "page" : undefined}
                            className={cn("flex min-h-14 items-center gap-4 px-5 text-base", active ? "font-semibold text-secondary" : "text-foreground active:bg-surface-muted")}
                          >
                            <Icon className={cn("size-5", active ? "text-secondary" : "text-muted-foreground")} aria-hidden />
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

export function AppShell({ areaLabel, nav, user, demo, children }: ShellProps) {
  return (
    <div className="min-h-dvh">
      <a href="#main" className="sr-only z-50 rounded-lg bg-surface px-4 py-2 focus:not-sr-only focus:fixed focus:left-2 focus:top-2">
        Bỏ qua điều hướng
      </a>
      {demo ? <DemoBanner /> : null}
      <SideNav areaLabel={areaLabel} nav={nav} demo={demo} />
      <div className="lg:pl-[248px]">
        <header className={cn("sticky z-20 border-b border-border bg-surface lg:border-transparent lg:bg-background", demo ? "top-9" : "top-0")}>
          <div className="mx-auto flex h-16 max-w-[1200px] items-center gap-4 px-4 sm:px-6 lg:px-8">
            <div className="lg:hidden">
              <Logo />
            </div>
            <div className="ml-auto flex items-center gap-1">
              <ThemeToggle />
              <AccountMenu user={user} />
            </div>
          </div>
        </header>
        <main id="main" className="mx-auto w-full min-w-0 max-w-[1200px] px-4 pb-28 pt-4 sm:px-6 lg:px-8 lg:pb-12 lg:pt-2">
          {children}
        </main>
      </div>
      <BottomTabs areaLabel={areaLabel} nav={nav} />
    </div>
  );
}

export function DemoBanner() {
  return (
    <div role="status" className="sticky top-0 z-40 flex h-9 items-center justify-center truncate bg-warning-strong px-4 text-center text-[13px] font-medium text-on-strong">
      Chế độ demo — dữ liệu mẫu<span className="hidden sm:inline">. Mọi thao tác ghi đều bị từ chối, không có dữ liệu thật nào được hiển thị.</span>
    </div>
  );
}
