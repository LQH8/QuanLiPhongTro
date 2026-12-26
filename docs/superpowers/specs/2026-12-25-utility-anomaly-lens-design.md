# Cảnh báo điện nước bất thường + lớp 3D "Điện nước" — thiết kế ngắn

Ngày: 2026-12-25 · Trạng thái: đã duyệt ("ok")

## Mục đích
Chủ trọ nhận ra sớm đồng hồ có vấn đề (rò nước, đồng hồ hỏng, gõ nhầm số, phòng bỏ trống mà vẫn tính người ở) ngay khi
ghi chỉ số, ở trang chủ và trên mô hình 3D — thay vì phát hiện khi khách khiếu nại hóa đơn.

## Hiện trạng
`packages/shared/src/utility-anomaly.ts` (`detectUsageAnomaly`) chỉ so với **tháng trước**; chỉ hiện ở ô trên trang Điện nước.

## Thiết kế (đã duyệt)
1. **Mức thường của chính đồng hồ đó**: trung vị lượng dùng của tối đa 6 kỳ trước kỳ đang xét, bỏ kỳ thay đồng hồ
   (`meter_reset`) và kỳ dùng 0 (phòng trống). Cần ≥ 3 kỳ; thiếu thì quay về so với tháng trước như cũ.
   Ngưỡng giữ nguyên: tăng ≥ 2× (và ≥ 30 kWh / 3 m³), giảm ≤ 0,3×; thêm "0 khi có người ở", "nhỏ hơn số cũ".
   Lời nhắc: "Tăng 2,4× so với mức thường", "Chỉ bằng 25% mức thường".
2. **Trang Điện nước**: công tắc "Chỉ hiện đồng hồ bất thường (N)" (`?anomaly=1`). Chỉ cảnh báo, không chặn lưu.
3. **Trang chủ › Việc hôm nay**: dòng "đồng hồ dùng bất thường" → `/dashboard/utilities?anomaly=1`.
4. **3D › lớp "Điện nước"**: Tăng bất thường · Thấp / bằng 0 · Bình thường · Chưa ghi tháng này · Không có người thuê.
   Tooltip và ngăn chi tiết phòng hiện điện/nước kỳ này so với mức thường, kèm link sang trang ghi chỉ số.
5. **Không migration**: tính lúc đọc bằng hàm dùng chung; thêm `SmartHostDataSource.listReadingsBetween(owner, from, to)`.

## Không làm
Không gửi thông báo (chuông / người thuê), không cron. Không thêm/sửa dữ liệu mẫu (quy tắc của chủ dự án) — demo chỉ
có bất thường tình cờ; quy tắc được kiểm bằng unit test.

## Approaches đã cân nhắc
- (chọn) Tính lúc đọc, thuần TS dùng chung: không đổi DB, demo/Supabase/mobile cùng kết quả.
- View/hàm SQL tính baseline: nhanh hơn với dữ liệu lớn nhưng cần migration và trùng logic với TS.
- Bảng lưu cảnh báo + cron + thông báo: cần migration, dễ báo nhầm cho người thuê khi chủ chỉ gõ sai — để sau.
