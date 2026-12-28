# Tạo nhiều phòng, dịch vụ & thiết bị bàn giao — thiết kế

Ngày: 2026-12-24 · Nhánh: `feat/homi-redesign` · Trạng thái: đã duyệt (phương án b)

## Mục đích
Chủ trọ 20–100 phòng phải thiết lập cả khu trong vài phút, không nhập từng phòng. Mỗi phòng có sẵn dịch vụ tính tiền
hằng tháng và **danh sách thiết bị bàn giao** (số lượng, tình trạng, giá trị đền bù) để sau này quyết toán trả phòng
đối chiếu và trừ cọc — nguồn tranh chấp lớn nhất giữa chủ và khách.

## Mục tiêu
- Tạo 1 phòng hoặc tạo nhiều phòng (wizard 3 bước) — cả hai đều gắn được dịch vụ + thiết bị.
- Sinh mã phòng theo mẫu, xem trước, phát hiện trùng, sửa/bỏ từng phòng, kiểm tra hạn mức gói ngay bước 1.
- Lưu nguyên tử: tất cả hoặc không phòng nào.
- Trang chi tiết phòng và drawer 3D: xem/ thêm / sửa / xóa / đổi tình trạng thiết bị, tổng giá trị tài sản phòng.

## Không làm (non-goals)
- Màn hình quyết toán trả phòng (chỉ chuẩn bị dữ liệu: bảng `room_assets` + hàm tổng giá trị).
- Ảnh thiết bị, lịch sử tình trạng theo thời gian, khấu hao.
- Sửa/thêm dữ liệu mẫu (demo dataset giữ nguyên; demo trả danh sách thiết bị rỗng).

## Chống mục tiêu (anti-goals)
- Tạo dở dang (một nửa số phòng được tạo khi lỗi).
- STAFF sửa được giá trị đền bù / xóa thiết bị; người thuê thấy thiết bị phòng khác.
- Trang chi tiết phòng bị lỗi khi migration chưa áp dụng lên Supabase thật.

## Ràng buộc
- Migration riêng, **chưa đẩy lên Supabase** — chờ duyệt. Code phải chạy được khi bảng/hàm chưa tồn tại
  (đọc thiết bị → rỗng + ghi chú; ghi → `NOT_CONFIGURED` thân thiện).
- Quy ước dự án: `owner_id` cách ly, tiền `bigint` VND `_amount`, Zod ở `packages/schemas`, lỗi qua `ActionResult`,
  đổi schema = migration + `packages/types` + `docs/DATABASE_DESIGN.md`.
- Phong cách Lofi Chill + nút analog của Homi; chữ + màu + icon cho tình trạng; responsive 390–1440; light/dark; reduced motion.

## Phương án đã cân nhắc
1. **Hàm DB `create_rooms_bulk` (SECURITY DEFINER, kiểm tra owner rõ ràng)** — một lần gọi = một transaction; trigger
   hạn mức gói vẫn chạy từng dòng. *Đã chọn*: đúng quy ước các hàm onboarding (`save_services`), nguyên tử thật.
2. Nhiều lệnh insert từ supabase-js — không nguyên tử (rooms xong, room_services lỗi → dở dang). Loại.
3. Chỉ dùng `rooms.amenities text[]` cho thiết bị — không có số lượng/tình trạng/giá trị. Loại (phương án a).

## Thiết kế

### Dữ liệu — migration `20261224000100_room_assets_bulk_rooms.sql`
`public.room_assets`: `id, owner_id, room_id, name (1–80), category, quantity int 1–999, condition, compensation_amount
bigint ≥ 0 (đền bù cho **mỗi cái**), note ≤ 300, sort_order, created_at, updated_at`.
- `category ∈ cooling | water_heater | furniture | appliance | kitchen | electrical | other`
- `condition ∈ good (Tốt) | needs_maintenance (Cần bảo trì) | broken (Hỏng)`
- FK `(owner_id, room_id) → rooms(owner_id, id) on delete cascade`; index `(room_id, sort_order)`.
- Trigger `set_updated_at`, `audit_row`, và `guard_room_asset_staff`: người không phải OWNER/MANAGER chỉ đổi được
  `condition`, `note`.
- RLS: select = OWNER/MANAGER của owner · STAFF phòng thuộc khu được giao · người thuê phòng của mình.
  insert/delete = OWNER/MANAGER. update = `can_access_room` (STAFF theo khu) + trigger guard.
- `public.create_rooms_bulk(p_owner_id, p_building_id, p_rooms jsonb, p_services jsonb)` → `uuid[]`:
  kiểm tra quyền, 1–200 phòng, mã 1–20 ký tự không trùng trong lô (không phân biệt hoa thường) và không trùng phòng
  sẵn có của tòa (`ROOM_CODE_TAKEN`), tầng thuộc tòa, số không âm, hạn mức gói (`PLAN_LIMIT_REACHED` trước khi insert),
  dịch vụ thuộc owner + đang bật + không phải điện/nước; chèn rooms → room_services → room_assets; ghi audit
  `rooms.bulk_create`. Lỗi bất kỳ → rollback cả lô.
- `private.room_asset_total(room_id)` không cần: tổng tính ở `packages/shared` (`assetTotalAmount`).

### Logic dùng chung — `packages/shared/src/room-batch.ts`
- `roomCodeFromPattern(pattern, { floor, index, pad })` — token `{tầng}` / `{floor}`, `{số}` / `{n}`; pad 1–3.
- `buildRoomBatch({ floors: [{id, level, name}], perFloor, pattern, pad, start })` → danh sách nháp.
- `findDuplicateCodes(drafts, existingCodes)` — trùng trong lô + trùng sẵn có, so sánh `trim().toUpperCase()`.
- `planRoomQuota({ maxRooms, currentRooms, requested })` → `{ allowed, remaining, over }` (`maxRooms null` = không giới hạn).
- `assetTotalAmount(assets)`, `ROOM_ASSET_CONDITION` (nhãn + tone), `ROOM_ASSET_CATEGORY`, `ASSET_PRESETS` (máy lạnh,
  nóng lạnh, giường, nệm, tủ quần áo, bàn ghế, kệ bếp, tủ lạnh, máy giặt, quạt, rèm, đèn…).

### Schema (Zod) — `packages/schemas`
`roomAssetInputSchema`, `roomAssetUpdateSchema`, `roomServicePickSchema`, `roomInputSchema` thêm `services?` + `assets?`,
`roomBatchInputSchema { buildingId, rooms: [{ code, floorId, areaM2, baseRentAmount, depositAmount, maxOccupants, assets }] (1–200), services }`
(superRefine: mã trùng trong lô).

### API — `@smarthost/api-client`
- `mutations.createRoomsBatch` → RPC; `createRoom` dùng RPC khi có dịch vụ/thiết bị (không thì insert cũ).
- `mutations.addRoomAsset / updateRoomAsset / deleteRoomAsset` (RLS + `owner_id` filter); trả về dòng đã lưu.
- `RoomDetail.assets: RoomAsset[]`, `RoomDetail.assetsAvailable: boolean`. Supabase: bảng chưa có → `[]` + false.
- `fromPostgrestError`: `ROOM_CODE_TAKEN`, `PGRST202/PGRST205/42P01/42883` → `NOT_CONFIGURED` ("cần áp dụng migration").

### Giao diện
- Nút "Thêm phòng" mở dialog rộng có Segmented **Tạo 1 phòng / Tạo nhiều phòng**.
- Wizard 3 bước (thanh bước có số vì là quy trình tuần tự): 1 Số lượng & mẫu tên · 2 Thông tin chung · 3 Dịch vụ & thiết bị.
  Bảng xem trước (sửa mã, bỏ phòng, sửa giá/diện tích riêng), cảnh báo trùng + hạn mức ngay khi gõ. Nút "Tạo X phòng".
- `ServicePicker` + `AssetEditor` dùng chung giữa form 1 phòng và wizard. AssetEditor: chip gợi ý, thêm tùy chỉnh,
  số lượng / tình trạng / đền bù, nút "Áp dụng cho tất cả phòng" (wizard).
- `RoomAssetsPanel` (client): bảng thiết bị + tổng giá trị, thêm/sửa/xóa/đổi tình trạng tại chỗ; dùng ở trang chi tiết
  phòng và drawer 3D (tải theo yêu cầu qua server action). STAFF chỉ đổi tình trạng.

## Để người làm tự quyết
Bố cục chi tiết, tên component phụ, thứ tự cột, số preset.
