---
name: Homi
description: Rental management for Vietnamese landlords — familiar like the Vietnamese apps they already use: icons with words, soft cards, big text, few words.
colors:
  background: "#F5F7FA"
  surface: "#FFFFFF"
  surface-muted: "#F1F5F9"
  border: "#E2E8F0"
  border-strong: "#CBD5E1"
  foreground: "#1E293B"
  muted-foreground: "#64748B"
  muted-foreground-subtle: "#475569"
  primary: "#142B4A"
  primary-hover: "#1E3A5F"
  primary-active: "#0F223B"
  primary-soft: "#EEF2F7"
  primary-foreground: "#FFFFFF"
  secondary: "#2563EB"
  secondary-hover: "#1D4ED8"
  secondary-active: "#1E40AF"
  secondary-soft: "#EFF6FF"
  secondary-foreground: "#FFFFFF"
  ring: "#2563EB"
  brand: "#0D9488"
  brand-soft: "#F0FDFA"
  brand-strong: "#0F766E"
  success: "#16A34A"
  success-soft: "#F0FDF4"
  success-strong: "#15803D"
  warning: "#D97706"
  warning-soft: "#FFFBEB"
  warning-strong: "#B45309"
  danger: "#DC2626"
  danger-hover: "#B91C1C"
  danger-active: "#991B1B"
  danger-soft: "#FEF2F2"
  danger-strong: "#B91C1C"
  danger-foreground: "#FFFFFF"
  info: "#2563EB"
  info-soft: "#EFF6FF"
  info-strong: "#1D4ED8"
  chart-1: "#142B4A"
  chart-2: "#7C95B3"
typography:
  headline:
    fontFamily: "Be Vietnam Pro, ui-sans-serif, system-ui, Segoe UI, Roboto, sans-serif"
    fontSize: "28px"
    fontWeight: 600
    lineHeight: 1.2
    letterSpacing: "-0.01em"
  figure:
    fontFamily: "Be Vietnam Pro, ui-sans-serif, system-ui, Segoe UI, Roboto, sans-serif"
    fontSize: "28px"
    fontWeight: 600
    lineHeight: 1.2
    fontFeature: "tnum"
  title:
    fontFamily: "Be Vietnam Pro, ui-sans-serif, system-ui, Segoe UI, Roboto, sans-serif"
    fontSize: "17px"
    fontWeight: 600
    lineHeight: 1.35
  body:
    fontFamily: "Be Vietnam Pro, ui-sans-serif, system-ui, Segoe UI, Roboto, sans-serif"
    fontSize: "16px"
    fontWeight: 400
    lineHeight: 1.5
  body-sm:
    fontFamily: "Be Vietnam Pro, ui-sans-serif, system-ui, Segoe UI, Roboto, sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.45
  caption:
    fontFamily: "Be Vietnam Pro, ui-sans-serif, system-ui, Segoe UI, Roboto, sans-serif"
    fontSize: "13px"
    fontWeight: 500
    lineHeight: 1.4
  button:
    fontFamily: "Be Vietnam Pro, ui-sans-serif, system-ui, Segoe UI, Roboto, sans-serif"
    fontSize: "15px"
    fontWeight: 600
    lineHeight: 1.3
rounded:
  sm: "6px"
  md: "8px"
  lg: "12px"
  xl: "16px"
  2xl: "20px"
  full: "9999px"
spacing:
  "1": "4px"
  "2": "8px"
  "3": "12px"
  "4": "16px"
  "5": "20px"
  "6": "24px"
  "8": "32px"
components:
  button-primary:
    backgroundColor: "{colors.secondary}"
    textColor: "{colors.secondary-foreground}"
    rounded: "{rounded.md}"
    typography: "{typography.button}"
    height: "44px"
  button-secondary:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.foreground}"
    rounded: "{rounded.md}"
    typography: "{typography.button}"
    height: "44px"
  card:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.lg}"
  icon-tile:
    rounded: "{rounded.xl}"
    size: "56px"
  badge-success:
    backgroundColor: "{colors.success-soft}"
    textColor: "{colors.success-strong}"
    rounded: "{rounded.full}"
  verified-badge:
    backgroundColor: "{colors.success-soft}"
    textColor: "{colors.success-strong}"
    rounded: "{rounded.full}"
  sidebar-item-active:
    backgroundColor: "{colors.secondary-soft}"
    textColor: "{colors.secondary-hover}"
    rounded: "{rounded.md}"
---

# Design System: Homi

## Overview
Homi looks and behaves like the Vietnamese management and payment apps its users already know (KiotViet, Sapo, MoMo, banking apps). A landlord at a meter box on a phone and a manager at a desk both see the same thing: what needs doing this month, as big icons with words, real names, rooms and amounts, and one clear button for each job.

The project owner rejected two earlier looks as "AI-made" (a navy sidebar with shadowed KPI cards; then a "design annual" sheet with mono uppercase labels, stamp seals and corner crosshairs). This system replaces both.

**Principles**
- **Few words.** A screen is a short title, numbers, names and buttons. No description paragraphs under headings, no explanatory sentences where an icon or a colour says it.
- **Icons with words.** Every job, section and menu item carries a Lucide icon in a soft rounded tile — never an icon alone, never an emoji.
- **One colour per kind of job.** Electricity/water = amber, money = green, rooms/bills = blue, repairs = red, people/contracts = navy.
- **Real data everywhere.** Every block shows actual rooms, names and amounts; empty blocks show an icon, a short title and the next action.
- **Honest system.** The verified badge appears only for facts the system verified itself.

## Colors
The approved brand palette (teal added 2026-12-09 with the Homi rename) lives only in `packages/config/src/design-tokens.ts` (mirrored in `frontend/web/src/app/brand.css`).
- **Teal** (`brand`): Homi identity — the lit "window" of the H logo, brand moments (landing, success states), "good" thresholds (occupancy > 90%), the new-row highlight. Never buttons. Text on `brand-soft` uses `brand-strong`.
- **Blue** (`secondary`): buttons, links, focus, the active menu item. Its soft tint (`secondary-soft`) grounds room/bill tiles.
- **Navy** (`primary`): the wordmark, people/contract tiles, room-code tiles.
- **Green / amber / red** (`success`, `warning`, `danger`) with their `*-soft` grounds and `*-strong` text: status and the kinds of job above.
- **Background** `#F5F7FA` under white cards. Text `foreground`, secondary text `muted-foreground-subtle`.

## Typography
Be Vietnam Pro everywhere (first-class Vietnamese diacritics), sentence case throughout.
- Page title 24–28px semibold; card title 17px semibold; body 15–16px; captions 13px medium. Nothing below 13px.
- Amounts use tabular figures. No monospace face, no uppercase letter-spaced labels.

## Layout
- **Web, desktop:** white sidebar (248px) with icon + word items grouped by job ("Hằng tháng", "Nhà & khách", "Quản lý"); content max 1200px.
- **Web, phone:** bottom tab bar (4 tabs + "Thêm" sheet), icon + word, ≥44px targets.
- **Owner home:** greeting → 5 quick-action tiles (Ghi điện nước, Hóa đơn, Thu tiền, Thêm khách, Sửa chữa) → "Chưa đóng tiền" with Gọi / Zalo → money this month with a progress bar → **room map by floor** → open repairs and recent payments.
- **Tenant (web portal and mobile app):** big "this month's bill" card with the amount, due date and a full-width "Thanh toán bằng QR" button, then a shortcut grid.

## Elevation & Depth
White cards with a 1px `border` and one gentle shadow (`--shadow-card`). Dialogs, menus and sheets use `--shadow-pop`; hovered room tiles and cards lift 2px into `--shadow-pop`. No gradients (except the skeleton shimmer band and the landing hero cursor glow), no glass, no decorative lines.

## Shapes
Inputs and buttons 8px, cards 12px (mobile 16px), icon tiles and quick-action tiles 16–20px, badges/avatars fully round.

## Components
- **IconTile** (`components/ui/icon-tile.tsx`, mobile `components/icon-tile.tsx`): icon in a soft rounded square, tones blue/green/amber/red/navy/gray.
- **Card / CardTitle:** CardTitle may lead with a small IconTile.
- **Room map** (`components/owner/room-map.tsx`): rooms as coloured tiles per floor (Đang thuê green, Còn nợ red, Trống blue, Đã cọc navy, Sửa chữa amber) with a legend; each tile names the room and the tenant's given name.
- **ContactButtons** (`components/owner/contact-buttons.tsx`): "Gọi" (`tel:`) and "Zalo" (`https://zalo.me/<số>`) links.
- **StatusBadge:** pill with dot + word; colour never alone.
- **VerifiedBadge** (`components/ui/seal.tsx`, mobile `components/seal.tsx`): green "✓" pill. Shown **only** for a payment matched by the bank webhook (`webhook_event_id` set — `isBankMatched()`), a verified landlord, or an active contract with `signed_at`. Never for cash or anything typed in. `MatchedMarker` is the small text form for list rows.

## Motion
Tokens in `packages/config/src/motion-tokens.ts` (web CSS vars `--dur-*` / `--ease-*`); full rules in `docs/BRAND_GUIDELINE.md` §10; live playground at `/design/motion`.
- Motion explains a change (new, moved, saved, paid, error); transform + opacity only; micro 150 ms, panels 320 ms, hero 560 ms; ease-out in, ease-in out, springs for drag/sheets.
- **Logo "H"** (`components/brand/logo-mark.tsx`): `draw` once on splash/landing/login, `loader` while loading, `success` after payment or a complete meter round.
- Primitives: `AnimatedNumber` (money counts up, exact final value), `ProgressFill`, `Stagger`/`FadeIn`, `SharedElement` (room tile → room detail morph), `AnimatedStatusBadge`, Button `loading`/`success`, shimmer `Skeleton`. Route content fades + rises 8 px; sidebar stays put. Theme toggle reveals in a circle from the button.
- Reduced motion (OS or the in-app "Giảm hiệu ứng chuyển động" switch) removes movement and loops; status is always colour + icon + word.

## Do's and Don'ts
- **Do** keep every screen to a title, figures, names and buttons; cut any sentence the screen works without.
- **Do** pair every icon with a word and every status colour with a word.
- **Do** keep touch targets ≥44px and body text ≥15–16px; test at 390px wide.
- **Don't** use uppercase letter-spaced labels, monospace labels, stamp seals, corner crosshairs, hairline "plate" grids, gradients, emoji or AI illustrations.
- **Don't** add colours outside the token file (`npm run brand:check`).
- **Don't** show a verified badge for a fact a person entered.
