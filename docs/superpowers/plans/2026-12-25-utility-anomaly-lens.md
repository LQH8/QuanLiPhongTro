# Utility anomaly alerts + 3D "Điện nước" lens — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

**Goal:** flag abnormal electricity/water usage against each meter's own usual level, on the utilities page, the dashboard and a new 3D lens.
**Architecture:** pure TS in `@smarthost/shared` (baseline + per-period anomalies) fed by one new read method; no DB change.
**Tech Stack:** TS, Next.js 16 server components, three.js scene (existing), Vitest, Playwright.
**Spec:** docs/superpowers/specs/2026-12-25-utility-anomaly-lens-design.md

## Global Constraints
- No migration, no notifications, no change to demo/sample data (`backend/api/src/demo/dataset.ts` untouched).
- Colours only from `@smarthost/config` tokens (brand:check). UI copy Vietnamese, identifiers English.
- Anomalies never block saving.

## Review Focus
1. A vacant month (usage 0) or a meter-replacement month must not drag the baseline down → excluded.
2. < 3 usable past periods → falls back to last month (old behaviour, old message) — no false "mức thường".
3. A room not occupied with no reading → lens "none", never "missing".
4. Reading for a period older than the current one (period picker) → baseline uses the 6 periods before *that* period.
5. Unparseable/negative consumption in history (bad legacy row) → skipped, not thrown.

### Task 1: shared baseline + anomalies
Files: `packages/shared/src/utility-anomaly.ts`, test `packages/shared/src/utility-anomaly.test.ts`.
Produces: `BASELINE_MONTHS=6`, `BASELINE_MIN_SAMPLES=3`, `meterKey(roomId, type)`, `median(xs)`,
`usageBaselines(history, period): Map<key, number>`, `detectUsageAnomaly({... baselineUsage?})` (result gains
`basis: "baseline" | "previous"`, `reference`), `periodAnomalies({ readings, history, period, occupiedRoomIds }): Map<key, UsageAnomaly>`.
Tests: median odd/even; baseline excludes reset + zero + out-of-window; <3 samples → absent; spike/drop vs baseline
message "mức thường"; fallback message "tháng trước"; periodAnomalies uses period-1 from history as previous usage.

### Task 2: data source `listReadingsBetween(ownerId, from, to)`
Files: `packages/types/src/data-source.ts`, demo + supabase data sources, test `backend/api/src/demo/demo.test.ts`.
Inclusive both ends, owner-scoped, normalised numbers.

### Task 3: utilities page + dashboard
Files: `frontend/web/src/app/dashboard/utilities/{page,meter-table,pending-toggle}.tsx`, `frontend/web/src/app/dashboard/page.tsx`.
`?anomaly=1` filter + count; cells pass `baselineUsage`; dashboard task row (tone amber, icon TriangleAlert).

### Task 4: 3D lens
Files: `building-3d/{model,colors,scene,view}.tsx|ts`, test `building-3d/model.test.ts`, `frontend/web/src/app/dashboard/rooms/page.tsx`.
`UtilityState = "alert" | "low" | "normal" | "missing" | "none"`, `utilityStateOf(...)`, `Room3D.utility`,
`toRooms3D(rooms, invoices, now, utility?)`, `UTILITY_COLOR`, lens `"utility"` (Segmented "Điện nước"), legend, tooltip, drawer rows.

### Task 5: verify + docs
typecheck, lint, brand:check, npm test, db:validate, demo build, e2e (add lens + toggle checks to `qa/building-3d.spec.ts`
and a utilities check); docs/DEVELOPMENT_STATUS.md row.
