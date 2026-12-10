---
version: 1
slug: "src-app-dashboard-page-tsx"
primary_target: "src/app/dashboard/page.tsx"
related_targets: []
---

# Owner workspace (web + tenant app) — SmartHost AI

Mode: Operate. Audience and jobs: PRODUCT.md (small phone-first landlords and professional desk managers equally; four month-end jobs). Scope of this redesign: web owner area, tenant portal, admin, auth, landing (as the same world), and the Expo tenant app.

## Direction contract

THESIS: The owner app reads as one quiet printed sheet from a design annual: near-white stock, 1 px hairline grid, the month's four jobs set as plates. It refuses the category default of a navy sidebar, a row of KPI cards and decorative charts.

OWN-WORLD: Ground #F5F7FA, plates #FFFFFF, ink #1E293B, headings navy #142B4A, hairlines #E2E8F0 / #CBD5E1, blue #2563EB only for actions and focus. Crosshair registration marks at the corners of top-level plates only; radius 0–2 px; primary = filled blue rectangle, secondary = 1 px ink outline. Be Vietnam Pro carries display (400, -0.02em) and body (16–17 px); JetBrains Mono uppercase labels at 12 px, +0.12em. Signature move: the confirmation seal, a circular text-ring stamp that appears only on facts the system verified itself (bank-matched payment, verified landlord, signed contract); it stamps in once (≤600 ms), stays static, and is skipped under reduced motion. Status colours only for status.

STORY: The landlord opens the app, sees the month and four jobs with counts, taps one and finishes it; knows exactly who has not paid; sees seals where money arrived by itself without checking bank statements.

FIRST VIEWPORT: Top bar 64 px: logo, uppercase nav CUỐI THÁNG · PHÒNG · NGƯỜI THUÊ · HÓA ĐƠN · SỬA CHỮA · THÊM ▾, account at right. Display title "Tháng 12/2026" (~64 px) with a meta line below. Four job plates in one hairline row: Ghi điện nước (12/35), Chưa đóng tiền (amount + rooms), Phòng trống (7), Sửa chữa (4 mở), each with its count and one action button. Below: the "Chưa thu" plate, a table ranked overdue first, seals on rows the bank just matched. Phone: same order, one column, bottom tab bar, primary action reachable by thumb.

FORM: challenger design-annual-s-plate-section, user's choice in the bolder re-roll round 1 (position: challenger, not grounded list); seed:a57b87d54ecdf0ae

ADAPTATIONS (recorded after the finish review, with product reasons):
- The readings job counts occupied rooms read / occupied rooms (e.g. 22/22), not all rooms, because only occupied rooms are metered.
- Bank-matched payments leave the unpaid list, so the seal lives in a "Vừa khớp ngân hàng" plate next to "Chưa thu" rather than on unpaid rows.
- Seal rule (web and mobile): in lists, only the latest bank-matched row carries the large seal, straddling the plate edge; other matched rows show the text marker "KHỚP NGÂN HÀNG". Detail pages (invoice, contract, verified landlord) carry the large seal straddling the plate edge.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
