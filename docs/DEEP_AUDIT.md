# DEEP_AUDIT — Homi (2026-12-18)

> Kiểm toán toàn repo trên nhánh `feat/homi-redesign` trước buổi bảo vệ: logic nghiệp vụ tiền, phân quyền & rò rỉ dữ liệu,
> chất lượng code, giao diện. Mỗi phát hiện được đọc lại trong code trước khi ghi; mã `B-*` (nghiệp vụ), `S-*` (bảo mật),
> `Q-*` (chất lượng), `V-*` (giao diện). Trạng thái: **FIXED** (đã sửa + có test), **DOC** (ghi nhận/quyết định, không đổi code),
> **OPEN** (còn lại, có lý do). Không thay đổi dữ liệu mẫu (`backend/api/src/demo/dataset.ts`, `backend/supabase/seed.sql`).

## 1. Tóm tắt

| Mức | Số phát hiện | FIXED | DOC / OPEN |
|---|---|---|---|
| HIGH | 2 (B-H1, B-H2) | 2 | 0 |
| MEDIUM | 9 nghiệp vụ + 2 bảo mật + 6 chất lượng + ~10 giao diện | tất cả trừ B-M7, S-M1 (quyết định) | B-M7 (cọc), S-M1 (DOC) |
| LOW | ~20 | phần lớn | xem §5 |

Không có lỗi phân quyền HIGH: mọi server action lấy `ownerId` từ phiên, mọi hàm `security definer` mới đặt
`search_path = ''`, kiểm tra vai trò + chủ nhà và thu hồi quyền `public/anon`.

Migration mới: `20261218000100_billing_integrity.sql`, `20261218000200_bank_account_routing.sql` — đã áp lên project Homi
ngày 2026-12-19 sau khi chủ dự án duyệt (`migration list --remote` khớp 25/25).

## 2. Logic nghiệp vụ (tiền, hóa đơn, hợp đồng)

| Mã | Mức | Vấn đề (đầu vào → kết quả sai) | Sửa | Test |
|---|---|---|---|---|
| B-H1 | HIGH | Thanh lý hợp đồng (UI luôn ngày hôm nay) → `status='terminated'`; `generateInvoices` chỉ lấy `active`, `create_invoice_with_items` báo `CONTRACT_NOT_ACTIVE` → **tháng cuối (tiền phòng theo ngày + chỉ số cuối) không bao giờ được lập hóa đơn** | Hợp đồng `terminated` vẫn lập được hóa đơn cho kỳ còn nằm trong thời hạn (`end_date >= period`); kỳ sau đó vẫn bị từ chối | PGlite "terminated contract is still billed…", vitest "bills the prorated final month" |
| B-H2 | HIGH | Gia hạn: `30/06 + 6 tháng → 30/12` (ngày kết thúc là **bao gồm**), tháng 12 bị tính 30/31 ngày: 3.000.000 → 2.903.226 đ | `extendEndDate()` trong `packages/shared/src/dates.ts` = (ngày sau end + n tháng) − 1 ngày: 30/06+6 → 31/12, 28/02/2027+12 → 29/02/2028 | `audit-fixes.test.ts` (7 ca) |
| B-M1 | MED | Có chỉ số nhưng thiếu bảng giá kỳ đó → dòng điện/nước **bị bỏ im lặng**, hóa đơn chỉ còn tiền phòng | `buildInvoiceDraftItems` báo lỗi theo hợp đồng ("chưa có bảng giá điện áp dụng cho kỳ này"), không tạo hóa đơn thiếu | vitest |
| B-M2 | MED | Hủy hóa đơn rồi sửa chỉ số vẫn bị chặn (kiểm tra mọi `invoice_items`, kể cả hóa đơn đã hủy) | Chỉ chặn khi hóa đơn chứa chỉ số chưa `void` | — (truy vấn PostgREST nhúng) |
| B-M3 | MED | Đảo giao dịch ngân hàng: sự kiện SePay vẫn `matched` → biến mất khỏi hàng chờ, không ghép lại được | `reverse_payment` đưa sự kiện về `manual` (`PAYMENT_REVERSED`) | PGlite |
| B-M4 | MED | Chuyển dư (3.000.000 cho hóa đơn 2.500.000): 500.000 đ **mắc kẹt**, không hiện, không ghép, không bỏ qua được | Hàng chờ hiện "phần dư chưa ghép"; `match_webhook_event` / `dismiss_webhook_event` làm việc trên phần chưa áp dụng (`private.webhook_event_unapplied`) | PGlite (ghép phần dư sang hóa đơn khác, không ghép 2 lần cùng hóa đơn, bỏ qua phần còn lại) |
| B-M5 | MED | Phát hành hóa đơn luôn hạn **5 ngày**, bỏ qua `payment_due_days` của hợp đồng → quá hạn sớm | `InvoiceDetail.paymentDueDays` lấy từ hợp đồng, truyền vào nút Phát hành | typecheck |
| B-M6 | MED | Thay đồng hồ: tính tiền theo số mới (bắt đầu từ 0) nhưng cảnh báo bất thường xét `mới − cũ` → không cảnh báo khi tính 1.200 kWh | `detectUsageAnomaly` dùng `calcConsumption` (đúng số được tính tiền) | `audit-fixes.test.ts` |
| B-M7 | MED | Tiền cọc chỉ được lưu; thanh lý không hoàn/khấu trừ cọc, không kiểm tra nợ | **FIXED (2026-12-25)** — biên bản nhận/trả phòng có ảnh + 2 chữ ký (khóa sau ký), `settle_deposit` trừ nợ hóa đơn bằng thanh toán `deposit`, trừ đền bù, ghi tiền hoàn; migration `20261227000100` đã áp lên Homi | PGlite `handover-checks.mjs` (4 nhóm), unit `handover.test.ts`, `handover-actions.test.ts`, e2e `qa/handover.spec.ts` |
| B-L1 | LOW | Hóa đơn 0 đ (giảm ≥ tạm tính) không trả được và bị đánh dấu "Quá hạn" | Phát hành → `paid`; `mark_overdue_invoices` và `displayInvoiceStatus` bỏ qua hóa đơn đã đủ | PGlite + vitest |
| B-L2 | LOW | `"CASH 12345678 SH7K2Q9MXA"` → ghép bỏ khoảng trắng rồi đọc ra `SH12345678` (mã giả) | Ưu tiên mã đứng riêng (token), chỉ ghép khi ngân hàng tách mã; trường `code` của SePay phải khớp **toàn bộ** (`isPaymentCode`) | vitest + sepay.test |
| B-L3 | LOW | Điện bậc thang lưu đơn giá 0 → số lượng × đơn giá ≠ thành tiền | Lưu đơn giá trung bình + ghi "giá bậc thang" | vitest |
| B-L4 | LOW | "Phát sinh" gồm cả hóa đơn nháp; số "quá hạn" ở Tổng quan dùng trạng thái lưu (khác badge); hợp đồng quá ngày kết thúc vẫn hiện "Đang hiệu lực" | Loại nháp; đếm quá hạn bằng `displayInvoiceStatus`; `displayContractStatus` (hiển thị "Hết hạn", vẫn gia hạn/thanh lý được) | vitest |
| B-L5 | LOW | Chặn sửa chỉ số đã lập hóa đơn chỉ ở TS, không có trigger DB | **DOC** — số tiền đã chụp vào `invoice_items`, không ảnh hưởng tiền | — |

Đã kiểm và **đúng**: công thức bậc thang (từ ≤ x < đến, bậc cuối mở), làm tròn VND chỉ ở TS (`roundVND` từng dòng), SQL chỉ
cộng `bigint` (số lẻ bị từ chối), tổng = max(tạm tính − giảm, 0), quy tắc quá hạn theo ngày Việt Nam ở cả TS và SQL,
khóa hóa đơn + idempotency trong `apply_payment_core`, `pickRate` khớp `set_utility_rate`, tiền phòng theo ngày.

## 3. Phân quyền & dữ liệu nhạy cảm

| Mã | Mức | Vấn đề | Xử lý |
|---|---|---|---|
| S-M1 | MED | MANAGER thấy **mọi** khu của chủ nhà (code + DATABASE_DESIGN), nhưng SECURITY.md/SRS ghi "theo `employee_assignments`" → tài liệu mâu thuẫn, form mời hứa sai | **DOC** — quyết định: MANAGER thay mặt chủ nhà vận hành toàn bộ (trừ nhân viên, gói, cài đặt); STAFF theo phân công. Sửa SECURITY.md, SRS.md, mô tả form "Mời nhân viên". Nếu cần giới hạn MANAGER theo khu: thêm `private.manager_property_ids()` vào policy + mọi hàm definer (ghi ở ROADMAP) |
| S-M2 | MED | Chủ nhà A khai số tài khoản của chủ B dưới **BIN ngân hàng khác** → mọi giao dịch của B thành "nhiều chủ" (`owner_id = null`), B mất thu tiền tự động và không ghép tay được | **FIXED** — `save_bank_account` từ chối số tài khoản chủ khác đã khai ở bất kỳ ngân hàng nào; webhook thu hẹp theo `gateway` (`bankMatchesGateway`) cho dữ liệu cũ. Rủi ro còn lại (ai khai trước giữ số) ghi nhận, xử lý qua hỗ trợ |
| S-L3 | LOW | `BANK_ACCOUNT_TAKEN` cho biết số tài khoản đã có trên Homi | DOC — không tránh được khi phải đảm bảo duy nhất; chỉ OWNER đăng nhập mới gọi được |
| S-L4 | LOW | Chủ nhà bị khóa vẫn tải/đọc hồ sơ xác minh của chính mình, sửa hội thoại AI của mình | DOC — không lộ dữ liệu nghiệp vụ |
| S-L5 | LOW | STAFF đọc ảnh đồng hồ mọi khu (storage policy dùng vai trò mặc định) | OPEN — ảnh đồng hồ không chứa dữ liệu cá nhân; ghi ROADMAP |
| S-L6 | LOW | SUPER_ADMIN đọc thô payload SePay qua REST (tên người chuyển, số tài khoản đầy đủ) trong khi màn admin cố ý che | **FIXED** — policy chỉ còn OWNER/MANAGER; admin dùng `admin_system_monitoring()` |
| S-L7 | LOW | Link mời / QR phòng dựng từ header Host | DOC — Vercel kiểm soát header; nên dùng `APP_URL` cố định khi đặt sau proxy khác |
| S-I8 | INFO | `action.ts` ghi `error.message` chưa qua `redact` | **FIXED** — `redactString(…, 300)` |

Đã kiểm và **an toàn**: 8 file server action (`guardedAction`, capability đúng thao tác, TENANT chỉ `portal.view`), FK ghép
`(owner_id, x_id)` chống IDOR, webhook (so khóa hằng thời gian, giới hạn tốc độ, 64 KB, idempotent), cron/health cần secret,
xuất CSV chống công thức (`= + - @`), `no-store`; CCCD chỉ hash + 4 số cuối; demo không ghi và bị chặn ở production;
mobile chỉ dùng publishable key; Realtime chỉ bảng `invoices` và áp RLS của người nhận.

## 4. Chất lượng code

| Mã | Vấn đề | Xử lý |
|---|---|---|
| Q-1 | Chuông thông báo "Đánh dấu đã đọc" chỉ đổi state cục bộ → tải lại là hiện lại | FIXED — gọi `markNotificationReadAction` (RLS: chỉ người nhận), giữ optimistic UI |
| Q-2 | Trợ lý AI + 3 trang tính lượng dùng `mới − cũ` (bỏ qua thay đồng hồ) | FIXED — `calcConsumption` (+ test AI tool) |
| Q-3 | Phần trăm "85.3%" (dấu chấm) lẫn "85,3%" | FIXED — `formatPercent`; `formatNumber` thay `toLocaleString` rải rác |
| Q-4 | Bản đồ phòng ở landing khác màu/nhãn với app | FIXED — dùng `ROOM_KIND` |
| Q-5 | Bảng trạng thái nằm ngoài `status.ts` | FIXED — gom về `packages/shared/src/status.ts` |
| Q-6 | `/design/motion` tiêu đề tiếng Anh, mở ở production | FIXED — tiêu đề Việt, `notFound()` ở production thật |
| Q-7 | Hàm trùng (`greeting`, `todayIso`, `initials`), file chết (`tabs`, `stat-card`, `occupancy-ring`) | FIXED |
| Q-8 | `any` / `@ts-ignore` | Sạch (0 trong code chính) |
| Q-9 | Chữ tiếng Anh / "SmartHost" hiển thị | Sạch; mã thanh toán tiền tố `SH` là định danh kỹ thuật (giải thích khi hỏi) |
| Q-10 | File > 400 dòng (`supabase-data-source.ts` 1.1k, `mutations/index.ts` 700…) | OPEN — tách theo miền sau bảo vệ; không đổi hành vi trước demo |

## 5. Giao diện (Visual QA)

Chụp 1440×900 + 390×844, sáng + tối (Playwright, bản build demo), xem từng ảnh. Lỗi nặng đã sửa: hàng "Cần ghép tay" trên
mobile bị bóp còn 1 ký tự; ô Chuyển khoản/Tiền mặt tràn số; hợp đồng quá ngày kết thúc vẫn đếm "Đang hiệu lực". Các lỗi
trung bình đã sửa:

- Tiêu đề trang Admin bị bóp còn vài ký tự trên mobile (`AdminTitle` giữ tối thiểu 14rem, nút xuống dòng).
- Cổng người thuê: số "Cần thanh toán" lấy tổng nợ mọi hóa đơn nhưng nút QR trả cho một hóa đơn → nay số lớn = phần còn lại
  của đúng hóa đơn có QR, thêm dòng "Tổng còn nợ … · xem các hóa đơn" khi còn hóa đơn khác.
- Tổng quan báo 7 hợp đồng sắp hết hạn, trang Hợp đồng báo 4 (tính cả hợp đồng đã quá hạn) → cả hai nguồn dữ liệu chỉ đếm
  `today ≤ end_date ≤ today+30`; "người đang ở" đếm từ mọi hợp đồng còn lưu `active`.
- Ô nhập/lịch hệ thống vẫn sáng khi bật giao diện tối → `color-scheme: dark` trên `html.dark`.
- Cột "Phát sinh" ở biểu đồ sáng gần như trùng nền → token `--chart-2` đậm hơn + viền `--chart-1`.
- Nhãn chữ IN HOA giãn chữ ("CÁC KHOẢN", nhãn báo cáo in) khó đọc khi chiếu → chữ thường 15px đậm.
- "Đã cọc" dùng màu cảnh báo (cam) dễ nhầm với "Quá hạn" → màu sky (thông tin); ô phòng trống rõ hơn ở nền tối.
- Hàng "Cần ghép tay", nút Tổng quan, thẻ khách thuê, bảng điện nước (ô đã lưu hiện chữ + khóa), trang đăng nhập/đăng ký vừa
  900px, PageHeader đưa nút lên cùng hàng tiêu đề, CTA landing thống nhất "Dùng miễn phí".
- VietQR: bỏ vệt quét và khía trang trí, mã vẽ màu `brand.qrInk` (#000000) trên nền #FFFFFF (web + mobile).

Còn lại (LOW, OPEN): ô lọc ngày ở Thu tiền dùng `<input type="date">` gốc; Chromium hiển thị định dạng theo **ngôn ngữ giao
diện của trình duyệt/hệ điều hành** (không theo `lang` của trang), nên Chrome tiếng Anh hiện "mm/dd/yyyy" — đã thấy trong ảnh
chụp. Giá trị gửi lên luôn là ISO `YYYY-MM-DD`, lọc đúng. Khắc phục khi demo: đặt Chrome tiếng Việt; lâu dài: bộ chọn ngày riêng.

## 6. Còn mở (có chủ đích)

- **B-M7 Quyết toán cọc** khi thanh lý (hoàn/khấu trừ, biên bản) — tính năng mới, cần bảng/luồng riêng.
- **S-M1 (tùy chọn)** giới hạn MANAGER theo khu — thay đổi RLS lớn, không làm sát ngày bảo vệ.
- **S-L5** ảnh đồng hồ theo phân công STAFF; **Q-10** tách file lớn.
- pgTAP chưa chạy (máy không có Docker); logic SQL được kiểm bằng PGlite (`npm run db:validate`).
