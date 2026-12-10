# ADR-0003: Interface `SmartHostDataSource` và chế độ demo có nhãn

**Ngày:** 2026-12-07 · **Trạng thái:** Accepted

## Bối cảnh
Giao diện cần phát triển và trình diễn trước khi có Supabase project và thông tin xác thực. Đề bài cấm dữ liệu giả
ở production và cấm "giả vờ đã tích hợp".

## Quyết định
- Mọi thao tác đọc của web/mobile đi qua interface `SmartHostDataSource` (`packages/types/src/data-source.ts`).
- Hai implementation trong `@smarthost/api-client`:
  - `SupabaseDataSource(client)` — dữ liệu thật, RLS theo session.
  - `DemoDataSource` — dữ liệu mẫu tất định trong bộ nhớ, chỉ đọc.
- Chọn bằng `DATA_MODE` (`NEXT_PUBLIC_DATA_MODE`, `EXPO_PUBLIC_DATA_MODE`); mặc định `supabase`.
- Ở demo: banner "Dữ liệu mẫu" luôn hiển thị, ghi trả `DEMO_READ_ONLY`, đăng nhập demo chọn vai trò.

## Hệ quả
- Màn hình không phụ thuộc trực tiếp vào bảng; đổi nguồn dữ liệu không sửa UI.
- Phải giữ hai implementation đồng bộ với interface (TypeScript bắt lỗi khi thiếu phương thức).
- Báo cáo tiến độ phân biệt rõ "UI implemented" (có thể chỉ chạy demo) với "Database connected".
