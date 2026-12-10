# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

(The tenant mobile app in `frontend/mobile` is a separate Expo / React Native surface for iOS and Android that shares this product record and brand; native platform conventions apply there.)

## Users

Confirmed with the owner of the project (2026-12-08): the owner-side app serves **two groups equally**:

- **Small individual landlords** — 1–3 boarding houses, roughly 10–60 rooms, do everything themselves, work mostly **on a phone**, often not comfortable with technology.
- **Professional landlords / management companies** — several buildings, MANAGER and STAFF employees, work mostly **on a computer**, need more figures at once.

The interface must be simple enough for the first group without slowing down the second.

Other audiences (from the codebase): **tenants** (người thuê) who view their room, contract, invoices and pay via VietQR, mostly on the mobile app; **staff** (MANAGER / STAFF) scoped to assigned buildings; **platform admins** (SUPER_ADMIN) who verify landlords and oversee the platform.

## Product Purpose

Homi (formerly SmartHost AI) replaces the landlord's notebook, spreadsheet and Zalo messages with one system: rooms, tenants, contracts, monthly utility readings, invoices, payment collection and repairs. Success = the month-end cycle (read meters → issue invoices → know who has paid) takes minutes instead of an evening, and tenants pay without the landlord chasing bank statements.

## Positioning

Payments reconcile themselves: every invoice carries its own payment code inside a VietQR, and bank-transfer notifications (SePay) are matched to invoices automatically — the landlord does not compare bank statements by hand. Each landlord's data is isolated at the database level, staff only see the buildings they are assigned to.

## Operating Context

The four most frequent jobs (confirmed), which must take the fewest steps:

1. **Read electricity/water meters and issue invoices** — month-end, room by room, then invoices in bulk.
2. **See who has not paid** — outstanding balances, reminders, recording cash payments.
3. **See vacant rooms and take in new tenants** — create a contract for a new tenant.
4. **Handle repairs** — receive tenant reports, assign staff, follow up.

Landlords often work standing in a corridor or at a meter box on a phone; professional managers work at a desk. Tenants receive an invoice, open it on their phone and pay by scanning the VietQR in their banking app.

## Capabilities and Constraints

- Monorepo: Next.js web (`frontend/web`), Expo app (`frontend/mobile`), shared packages; Supabase (Postgres + RLS) backend.
- Roles: SUPER_ADMIN, OWNER, MANAGER, STAFF, TENANT. Hidden UI is never the security boundary.
- Money is integer VND; dates shown in Asia/Ho_Chi_Minh; all UI copy in Vietnamese.
- Demo mode shows sample data with a visible banner and refuses writes.
- **Not built yet (undecided scope):** public room search / listings marketplace, map, listing moderation, abuse reports, AI assistant answers, OCR.

## Brand Commitments

Approved by the project owner and binding (docs/BRAND_GUIDELINE.md):

- Palette: Navy `#142B4A` (identity), Primary Blue `#2563EB` (actions/accents only), Background `#F5F7FA`, Surface `#FFFFFF`, Text `#1E293B` / `#64748B`, Border `#E2E8F0`, Success `#16A34A`, Warning `#D97706`, Error `#DC2626`, Info `#2563EB`. No new brand colours.
- Typeface: "Inter **or an equivalent sans-serif** with good Vietnamese support"; one type system across web and mobile.
- Personality: trustworthy, modern, professional, transparent, simple, easy to use. Must not look like a free dashboard template or an experimental AI product. No gratuitous gradients, no decorative icons, no excessive colours or motion.
- Project-owner feedback (2026-12-08): the current UI still feels "too AI"; it must become friendlier and easier to use.

## Evidence on Hand

- Real product copy and flows in `frontend/web/src` and `frontend/mobile/src`; sample (demo) data in `backend/api/src/demo/dataset.ts` — clearly labelled sample data, not customers.
- No real customers, testimonials, usage statistics, press or photography exist. Do not invent them.

## Product Principles

1. **The month-end job first.** Meter readings, invoices and "who hasn't paid" are always one tap away and never buried under charts.
2. **Plain Vietnamese, no jargon.** Labels name the action and the money in words a non-technical landlord uses.
3. **Phone-first, desk-ready.** Every task completes comfortably on a phone; the desktop adds density, not different workflows.
4. **Money is unambiguous.** Amounts owed, paid and remaining are always explicit; payment status is never inferred from colour alone.
5. **Honest system.** Sample data, unconfigured features and refusals are stated plainly; nothing pretends to work.

## Accessibility & Inclusion

WCAG 2.2 AA (contrast, keyboard, focus, labels). Larger, comfortable touch targets (≥ 44 px) and readable type for older, less technical landlords using phones.
