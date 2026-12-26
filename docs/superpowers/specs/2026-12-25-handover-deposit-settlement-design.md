# Biên bản bàn giao có ảnh + chữ ký và quyết toán cọc — thiết kế

Ngày: 2026-12-25 · Trạng thái: đã duyệt ("ok làm đi, chọn ghi thanh toán bằng cọc") · Khép mục mở **B-M7** (DEEP_AUDIT).

## Vì sao
Tranh chấp tiền cọc là chuyện cãi nhau nhiều nhất giữa chủ trọ và người thuê. Hôm nay Homi chỉ lưu `deposit_amount`;
hộp thoại "Trả phòng" hiện số hoàn cọc *tạm tính*, không có bằng chứng tình trạng phòng, không trừ nợ, không ghi gì.
Mục tiêu: có bằng chứng (ảnh lúc nhận và lúc trả, hai chữ ký) và một bản quyết toán đóng sổ đúng — nợ hóa đơn được trừ
vào cọc bằng một khoản thanh toán thật, hư hỏng thiết bị trừ theo giá đền bù, phần còn lại là tiền hoàn.

## Mục tiêu / không làm / phản mục tiêu
- Làm: biên bản **nhận phòng** và **trả phòng** theo hợp đồng; ảnh từng thiết bị (≤ 3 ảnh/món); chữ ký tay của người thuê
  và chủ trên cùng một thiết bị; khóa sau khi ký; bản in A4 (trình duyệt "Lưu PDF"); quyết toán cọc trừ nợ bằng khoản
  thanh toán `method = 'deposit'`; người thuê xem biên bản và quyết toán của mình ở cổng người thuê (web).
- Không làm: ký từ xa qua cổng người thuê, chữ ký số pháp lý, chuyển tiền hoàn qua ngân hàng, sửa biên bản đã ký,
  giao diện app mobile, thêm dữ liệu mẫu.
- Phản mục tiêu: sửa `paid_amount` ngoài `apply_payment_core`; ảnh/chữ ký ở bucket public; người thuê thấy biên bản của
  phòng khác; một khoản cọc bị trừ hai lần.

## Cách làm (đã chọn)
Cách xử lý hóa đơn còn nợ khi trừ cọc:
- **(a) Ghi thanh toán bằng cọc — ĐÃ CHỌN.** Mỗi hóa đơn còn nợ nhận một `payments` `method='deposit'` qua
  `private.apply_payment_core` (khóa, idempotent, audit, thông báo). Hóa đơn đóng, báo cáo doanh thu đúng.
- (b) Chỉ ghi con số trong biên bản — bị loại: hóa đơn vẫn "Quá hạn" mãi, sổ sách lệch.
- (c) Tạo hóa đơn âm / credit note — bị loại: đụng công thức hóa đơn trong `billing.ts`, quá lớn cho phạm vi này.

## Luồng
1. **Nhận phòng** (hợp đồng `active`, OWNER/MANAGER): nút "Biên bản nhận phòng" trên trang Hợp đồng. Danh sách thiết bị
   của phòng (`room_assets`) hiện sẵn; mỗi món: tình trạng, ghi chú, chụp ≤ 3 ảnh. Lưu nháp được. "Ký và hoàn tất":
   người thuê gõ họ tên + ký, chủ ký → biên bản `completed`, khóa.
2. **Trả phòng** giữ nguyên hộp thoại hiện có (ngày, chốt đồng hồ, lý do → hóa đơn tháng cuối dạng nháp). Màn kết quả
   thêm bước tiếp: "Kiểm tra thiết bị & quyết toán cọc".
3. **Quyết toán cọc** (hợp đồng `terminated`): nút "Quyết toán cọc" trên hợp đồng đã kết thúc. Ba bước:
   - Kiểm tra thiết bị: mỗi món hiện ảnh/tình trạng lúc nhận (nếu có biên bản nhận) cạnh ảnh chụp lúc trả; chọn tình trạng,
     số lượng hỏng/thiếu, tiền đền bù gợi ý = số hỏng × `compensation_amount` (chủ sửa được).
   - Ký: như bước nhận phòng → biên bản trả phòng `completed`; tình trạng thiết bị của phòng cập nhật theo biên bản.
   - Quyết toán: xem `cọc − nợ hóa đơn − đền bù`; chọn cách hoàn (tiền mặt / chuyển khoản) → "Quyết toán". Không cho
     quyết toán khi hợp đồng còn hóa đơn **nháp** (phải phát hành hoặc hủy hóa đơn tháng cuối trước).

## Quy tắc tiền (DB là nơi tính, UI chỉ hiển thị)
- `available = deposit_amount`. Hóa đơn mở (`issued/partially_paid/overdue`) theo hạn thanh toán cũ trước:
  `offset = min(available, còn nợ)` → `apply_payment_core(..., 'deposit', idempotency 'deposit:<contract>:<invoice>')`.
- `damage = Σ charge_amount` của biên bản trả phòng; `damage_covered = min(available còn lại, damage)`.
- `refund = available còn lại − damage_covered` (≥ 0). `damage_unpaid = damage − damage_covered` (khách còn nợ đền bù,
  thu ngoài app). Nợ hóa đơn chưa trừ hết vẫn nằm trên hóa đơn, thu bằng QR như thường.
- Một hợp đồng chỉ quyết toán một lần (`unique (contract_id)`); bản quyết toán không sửa/xóa.
- Khoản thanh toán `method='deposit'` không đảo được bằng `reverse_payment` (`DEPOSIT_OFFSET_LOCKED`) — nó thuộc bản quyết toán.
- Doanh thu: khoản trừ cọc tính như thu tiền (tiền phòng đã phát sinh). Trang Thanh toán hiện nhóm "Trừ cọc".

## Dữ liệu (migration riêng, chưa đẩy lên Supabase cho tới khi được duyệt)
- `handover_reports`: owner_id, contract_id, room_id, kind (`move_in`/`move_out`), status (`draft`/`completed`), note,
  tenant_signed_name, tenant_signature_path, owner_signature_path, completed_by, completed_at; `unique (contract_id, kind)`.
- `handover_items`: report_id, asset_id (nullable — thiết bị có thể bị xóa sau), name, quantity, condition,
  unit_compensation_amount (chụp lại lúc lập), damaged_quantity, charge_amount, note, photo_paths text[] (≤ 3), sort_order.
- `deposit_settlements`: contract_id unique, move_out_report_id, deposit_amount, debt_offset_amount, damage_amount,
  damage_covered_amount, refund_amount, damage_unpaid_amount, refund_method (`cash`/`bank_transfer`), note, settled_by, settled_at.
- `payments.method` thêm `deposit`.
- Bucket private `handover-files`, đường dẫn `{owner_id}/{report_id}/{uuid}.{ext}`; ghi: OWNER/MANAGER của chủ đó;
  đọc: phía chủ (has_owner_access) hoặc người thuê của đúng hợp đồng đó; không update/delete (bằng chứng).
- Chỉ ghi qua RPC SECURITY DEFINER: `save_handover_report`, `complete_handover_report`, `settle_deposit`. RLS đọc:
  phía chủ theo `can_access_room`; người thuê theo `private.my_contract_ids()`. Audit trigger trên cả ba bảng.

## Phần để người làm tự quyết
Bố cục chi tiết các bước, nén ảnh phía client trước khi tải (≤ 5 MB), canvas chữ ký (pointer events, xuất PNG), vị trí
nút trong cổng người thuê, tên mã lỗi phụ.

## Kiểm thử
PGlite: luồng đầy đủ (nhận → trả → quyết toán), trừ cọc một phần/đủ/dư, idempotent (gọi lại không trừ lần hai), chặn khi
còn hóa đơn nháp, chặn người thuê/chủ khác, khóa sau ký, `reverse_payment` từ chối khoản cọc, quyền storage.
Unit: mutations + server actions. e2e demo: nút hiện đúng chỗ, ghi trả `DEMO_READ_ONLY`.
