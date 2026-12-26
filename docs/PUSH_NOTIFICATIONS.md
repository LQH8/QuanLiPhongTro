# Thông báo đẩy (Web Push)

Thông báo hiện trên điện thoại hoặc máy tính kể cả khi không mở Homi. Dùng chuẩn Web Push của trình duyệt: không cần tài khoản
Expo, Firebase hay Apple. Dùng được cho chủ nhà, quản lý, nhân viên, người thuê và quản trị.

## Luồng
1. Người dùng bấm **Bật** trong chuông thông báo (`components/shared/push-toggle.tsx`). Trình duyệt cấp một địa chỉ nhận;
   `save_push_subscription` lưu vào `push_subscriptions`. Homi gửi ngay một thông báo thử.
2. Hàm hay trigger nào ghi `notifications` thì trigger `queue_push` xếp vào `private.push_queue` (chỉ khi người nhận có thiết bị)
   rồi gọi `POST /api/push/dispatch` qua `pg_net`, sau khi giao dịch commit.
3. Route lấy từng lô bằng `claim_push_batch`, mã hóa và gửi (`lib/server/push.ts`), rồi `finish_push_batch`.
4. `public/sw.js` hiện thông báo; bấm vào thì mở đúng trang.

Dịch vụ đẩy bận: thử lại sau ít nhất 5 phút ở lần gọi kế tiếp, tối đa 3 lần, bỏ sau 24 giờ. Cron hằng ngày (`send-push`) gửi phần còn sót.

## Bảo mật
- Chỉ nhận địa chỉ của Google, Mozilla, Apple, Microsoft (Zod và `check` trong DB), nên server không bị lợi dụng để gọi địa chỉ khác.
- Nội dung được mã hóa bằng khóa của thiết bị; dịch vụ đẩy không đọc được. Khóa không bao giờ trả về client.
- Đăng xuất: xóa thiết bị đang dùng. Đặt lại mật khẩu: xóa mọi thiết bị. Người khác bật trên cùng trình duyệt: thiết bị chuyển sang người đó.
- Phiên tự hết hạn mà không bấm Đăng xuất thì thiết bị vẫn nhận thông báo của tài khoản cũ.
- Lỗi gửi không bao giờ làm hỏng giao dịch hóa đơn hay thanh toán.

## Cài đặt (một lần, theo thứ tự)
1. Áp migration `20270101000100_push_notifications`.
2. Tạo khóa: `npx web-push generate-vapid-keys` và một chuỗi ngẫu nhiên ≥ 32 ký tự.
3. Vercel (Production): `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `PUSH_DISPATCH_SECRET`; `SITE_URL` phải là địa chỉ https. Deploy lại.
4. Supabase SQL Editor: `select vault.create_secret('<SITE_URL>/api/push/dispatch', 'push_dispatch_url');` và
   `select vault.create_secret('<PUSH_DISPATCH_SECRET>', 'push_dispatch_secret');`

Thiếu bước 3: nút bật bị ẩn. Thiếu bước 4: thông báo chỉ được gửi mỗi ngày một lần. Đổi khóa VAPID thì mọi người phải bật lại.

## Giới hạn
- iPhone/iPad: iOS 16.4 trở lên và phải **Thêm vào MH chính**, mở Homi từ biểu tượng đó.
- Trình duyệt nằm trong Zalo hoặc Facebook thường không hỗ trợ: mở bằng Chrome hoặc Safari.
- App Expo chưa có thông báo đẩy riêng.

## Kiểm tra
`scripts/lib/push-checks.mjs`, `push.test.ts`, `push-device.test.ts`, `push-worker.test.ts`, `push-toggle.test.tsx`, e2e `push.spec.ts`.
