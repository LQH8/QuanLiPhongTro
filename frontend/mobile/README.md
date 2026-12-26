# Homi — Mobile (người thuê)

Expo SDK 58 + Expo Router. Ứng dụng dành cho người thuê phòng: phòng đang thuê, hợp đồng, hóa đơn,
thanh toán VietQR, lịch sử giao dịch, điện nước, quét QR phòng, yêu cầu sửa chữa, thông báo, hồ sơ.

## Chạy

```bash
cp frontend/mobile/.env.example frontend/mobile/.env   # đặt EXPO_PUBLIC_DATA_MODE=demo để xem dữ liệu mẫu
npm run dev:mobile                               # = expo start trong frontend/mobile
```

- `EXPO_PUBLIC_DATA_MODE=demo`: dữ liệu mẫu, có banner "Chế độ demo", không ghi dữ liệu.
- Chế độ thật: cần `EXPO_PUBLIC_SUPABASE_URL` + `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`; quyền truy cập do RLS quyết định.
- Camera/ảnh dùng module native có sẵn trong Expo Go của SDK 58; nếu thêm thư viện native khác cần development build.
- Thông báo đẩy chỉ có trong bản cài thật (EAS build), không có trong Expo Go: xem `docs/PUSH_NOTIFICATIONS.md`.

## Kiểm tra

```bash
cd frontend/mobile
npx tsc --noEmit
npx expo export --platform android --output-dir <thư mục tạm>   # chứng minh Metro bundle được
```

## Cấu trúc

- `src/app/` — màn hình (Expo Router). `(auth)` đăng nhập/đăng ký, `(tabs)` 5 tab, còn lại là màn hình chi tiết.
- `src/components/` — UI dùng chung (Button, TextField, Card, StatusBadge, EmptyState, …).
- `src/theme/index.ts` — màu lấy từ `@smarthost/config` (design-tokens). Không viết mã màu trực tiếp trong màn hình.
- `src/theme/fonts.ts` — nơi DUY NHẤT khai báo font (đổi sang Inter chỉ sửa file này).
- `src/providers/` — auth (Supabase hoặc demo), data source, React Query.
- `metro.config.js` — ánh xạ `@smarthost/*` tới `packages/*` (tránh lỗi junction khác hoa/thường ổ đĩa trên Windows).
