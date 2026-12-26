# Tạo nhiều phòng + Thiết bị bàn giao — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Owner creates 1 or N rooms (pattern names, preview, duplicate + quota checks) with services and handover equipment, saved atomically; equipment is viewable/editable on room detail and the 3D drawer.

**Architecture:** One SECURITY DEFINER DB function `create_rooms_bulk` does the atomic write; a new RLS table `room_assets`
holds equipment. Pure naming/quota logic lives in `packages/shared/src/room-batch.ts` (unit-tested); Zod schemas in
`packages/schemas`; mutations in `@smarthost/api-client`; client UI shares `ServicePicker`/`AssetEditor`/`RoomAssetsPanel`.

**Tech Stack:** Postgres/Supabase (PGlite validation), TypeScript 6, Zod 4, Next.js 16 Server Actions, React 19, RHF, Tailwind 4.

**Spec:** `docs/superpowers/specs/2026-12-24-room-bulk-create-assets-design.md`

## Global Constraints
- Migration is written and validated locally only — never `db push` without the user's explicit approval.
- Money integer VND `bigint`, suffix `_amount`; display `formatVND()`.
- `owner_id` from the server session only; every query also filters by it.
- UI copy Vietnamese, identifiers English; status = label + colour + icon.
- No hex/rgb or raw Tailwind palette classes outside token files (brand:check).
- Demo dataset untouched; demo returns `assets: []`, writes return `DEMO_READ_ONLY`.
- Must not break when the migration is not yet applied (reads → `[]`, writes → `NOT_CONFIGURED`).
- No commit, no push, no merge.

## Review Focus
- Existing room code differs only in case/whitespace ("a101 " vs "A101") → flagged as duplicate in UI and rejected by DB.
- Plan with `max_rooms = null` (unlimited) → never blocks; quota exactly reached (current + n = max) → allowed.
- Migration missing on the real project → room detail still renders; bulk create shows "cần áp dụng migration".
- STAFF updating `compensation_amount` or deleting an asset → rejected by DB (guard trigger / RLS).
- Wizard with all rooms removed or 0 floors selected → submit disabled, no request sent.

---

### Task 1: Shared batch logic
**Files:** Create `packages/shared/src/room-batch.ts`, `packages/shared/src/room-batch.test.ts`; Modify `packages/shared/src/index.ts`.
**Produces:**
- `roomCodeFromPattern(pattern: string, p: { floor: number; index: number; pad: number }): string` — tokens `{tầng}`/`{floor}` → floor level, `{số}`/`{n}` → index padded to `pad` digits.
- `buildRoomBatch(o: { floors: {id: string; level: number; name: string}[]; perFloor: number; pattern: string; pad: number; start?: number }): RoomDraftSeed[]` with `RoomDraftSeed = { key: string; floorId: string; floorName: string; code: string }`.
- `normalizeRoomCode(code: string): string` (trim + upper), `findDuplicateCodes(codes: string[], existing: string[]): Set<string>` (normalized codes that repeat in batch or exist).
- `planRoomQuota(o: { maxRooms: number | null; currentRooms: number; requested: number }): { allowed: boolean; remaining: number | null; over: number }`.
- `assetTotalAmount(a: { quantity: number; compensation_amount: number }[]): number`.
- `ROOM_ASSET_CONDITION: Record<RoomAssetCondition, StatusMeta>` (good→success "Tốt", needs_maintenance→warning "Cần bảo trì", broken→danger "Hỏng"), `ROOM_ASSET_CATEGORY` labels, `ASSET_PRESETS: {name; category; compensation_amount}[]`.
- [ ] Tests: `{tầng}{số}` floor 1 idx 1 pad 2 → "101"; `A{tầng}{số}` floor 3 idx 12 pad 2 → "A312"; pad 1 → "11"; buildRoomBatch 2 floors × 3 → 6 codes 101..103, 201..203; duplicates `["101","a102"," A102"]` vs existing `["101"]` → {"101","A102"}; quota (10, 8, 2) allowed remaining 2; (10, 8, 3) not allowed over 1; (null, 500, 200) allowed remaining null; assetTotalAmount qty 2 × 500000 + 1 × 0 = 1000000.
- [ ] Run `npx vitest run packages/shared/src/room-batch.test.ts` (PowerShell) → FAIL, implement, → PASS.

### Task 2: Types + Zod schemas
**Files:** Modify `packages/types/src/{enums,database,view-models}.ts`, `packages/schemas/src/property.ts` (+ test file `packages/schemas/src/room-batch.test.ts`).
**Produces:** `ROOM_ASSET_CONDITIONS`, `ROOM_ASSET_CATEGORIES` + types; `RoomAsset` row; `Tables.room_assets`; `RoomDetail.assets: RoomAsset[]`, `RoomDetail.assetsAvailable: boolean`.
Schemas: `roomAssetInputSchema {name 1–80, category, quantity int 1–999, condition, compensationAmount int ≥0 ≤ 1e9, note ≤300 | null}`,
`roomAssetCreateSchema {roomId uuid, data: roomAssetInputSchema}`, `roomAssetUpdateSchema {assetId uuid, data}`, `roomAssetDeleteSchema {assetId}`,
`roomServicePickSchema {serviceId uuid, unitPriceAmount int ≥0 | null}`, `roomInputSchema` += `services: pick[] max 20 default []`, `assets: asset[] max 50 default []`,
`roomBatchInputSchema {buildingId, services, rooms: (roomCore + floorId + assets)[] 1–200}` with superRefine duplicate code (normalized) → issue at `rooms.<i>.code` "Mã phòng bị trùng trong danh sách".
- [ ] Tests: batch with "A101" and "a101 " fails at `rooms.1.code`; 201 rooms fails; negative compensation fails; valid batch of 2 parses with defaults.

### Task 3: Migration + PGlite checks + docs
**Files:** Create `backend/supabase/migrations/20261224000100_room_assets_bulk_rooms.sql`, `scripts/lib/room-batch-checks.mjs`; Modify `scripts/validate-migrations.mjs`, `docs/DATABASE_DESIGN.md`.
Per spec §Dữ liệu. `create_rooms_bulk(p_owner_id uuid, p_building_id uuid, p_rooms jsonb, p_services jsonb default '[]') returns uuid[]`.
Room json keys: `code, floor_id, area_m2, base_rent_amount, deposit_amount, max_occupants, amenities, description, assets[]`; asset keys `name, category, quantity, condition, compensation_amount, note`. Service keys `service_id, unit_price_amount`.
- [ ] Checks: owner A creates 3 rooms with 1 service + 2 assets each → 3 rooms, 3 room_services, 6 assets, audit row; duplicate with existing "A101" (case-insensitive "a101") → `ROOM_CODE_TAKEN` and 0 new rows; duplicate inside batch → `ROOM_CODE_TAKEN`; over plan → `PLAN_LIMIT_REACHED`, 0 rows; owner B / STAFF calling for owner A → `FORBIDDEN`; metered/foreign service → `INVALID_INPUT`; STAFF sees assets of property 1 only, can update condition, cannot update compensation (`ASSET_FIELD_FORBIDDEN`), cannot insert/delete; owner B sees 0 assets.
- [ ] Run `npm run db:validate` → all pass.

### Task 4: API client (mutations, data sources, errors)
**Files:** Modify `backend/api/src/mutations/index.ts`, `backend/api/src/errors.ts`, `backend/api/src/supabase/supabase-data-source.ts`, `backend/api/src/demo/demo-data-source.ts`; Test `backend/api/src/mutations/room-batch.test.ts`.
**Produces:** `createRoomsBatch(c, ownerId, input: RoomBatchInput): ActionResult<{ ids: string[] }>`; `createRoom` uses RPC when services/assets non-empty;
`addRoomAsset(c, ownerId, input) / updateRoomAsset(c, ownerId, input) → ActionResult<RoomAsset>`, `deleteRoomAsset → ActionResult<Id>`, `listRoomAssets(c, ownerId, roomId) → ActionResult<{assets; available}>`.
Errors: `ROOM_CODE_TAKEN` → CONFLICT "Mã phòng đã tồn tại trong tòa nhà này.", `ASSET_FIELD_FORBIDDEN` → FORBIDDEN, `PGRST202|PGRST205|42P01|42883` → NOT_CONFIGURED "Tính năng cần áp dụng migration mới trên cơ sở dữ liệu.".
- [ ] Tests (fake client): batch RPC receives snake_case payload with `p_owner_id` = session owner (ignores forged owner); RPC error PGRST202 → NOT_CONFIGURED; invalid input never calls RPC.

### Task 5: Server actions + UI
**Files:** Modify `frontend/web/src/lib/server/owner-actions.ts`, `frontend/web/src/components/forms/room-forms.tsx`, `frontend/web/src/components/ui/dialog.tsx` (size `xl`), `frontend/web/src/app/dashboard/rooms/page.tsx`, `frontend/web/src/app/dashboard/rooms/[id]/page.tsx`, `frontend/web/src/components/owner/building-3d/view.tsx`;
Create `frontend/web/src/components/forms/room-batch-wizard.tsx`, `frontend/web/src/components/forms/room-extras.tsx` (ServicePicker, AssetEditor), `frontend/web/src/components/owner/room-assets-panel.tsx`.
Actions: `createRoomsBatchAction`, `addRoomAssetAction`, `updateRoomAssetAction` (capability: room.manage, or STAFF with only condition/note), `deleteRoomAssetAction`, `listRoomAssetsAction` (room.view).
Rooms page passes `services` (active, non-metered), `existingCodes` per building, `quota {maxRooms, currentRooms}`.
- [ ] e2e (`tests/e2e/qa/room-batch.spec.ts`, demo build): open "Thêm phòng" → "Tạo nhiều phòng", pick 2 floors × 3 → preview 6 rows, rename one to an existing code → duplicate warning, submit shows DEMO_READ_ONLY toast; room detail shows "Thiết bị bàn giao" card; 390px no horizontal overflow.

### Task 6: Verification
- [ ] `npm run typecheck`, `npm run lint`, `npm run brand:check` (web), `npm test`, `npm run db:validate`; screenshots 1440×900 & 390×844, light/dark, reduced motion.
