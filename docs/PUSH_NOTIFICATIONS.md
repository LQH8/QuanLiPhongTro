# Thông báo đẩy (web và app điện thoại)

Thông báo hiện trên điện thoại hoặc máy tính kể cả khi không mở Homi. Bản web dùng chuẩn Web Push của trình duyệt, không cần tài khoản
Expo, Firebase hay Apple; app điện thoại (người thuê) thì cần, xem mục *App điện thoại*. Bản web dùng được cho chủ nhà, quản lý, nhân viên, người thuê và quản trị.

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

## App điện thoại
Dùng chung hàng đợi và route ở trên. App lấy mã Expo của máy (`src/lib/push.ts`) và lưu bằng `save_push_subscription(token, null, null)`;
server gửi qua Expo (`sendToApp`). Expo đọc được nội dung, nên chỉ gửi tiêu đề chung và câu "Mở Homi để xem chi tiết.", không có số tiền hay tên.
Biên nhận được kiểm tra ở lần gửi sau; máy đã gỡ app thì bị xóa khỏi danh sách.

Nút **Bật** nằm ở tab Tài khoản và bị ẩn khi: chế độ demo, bản web, Expo Go, hoặc chưa có mã dự án EAS. Đăng xuất thì gỡ máy khỏi danh sách.

Cài đặt (một lần, chạy trong `frontend/mobile`):
1. Áp migration `20270102000100_push_mobile_app` và deploy web.
2. Tạo tài khoản Expo, `npx eas-cli login`, rồi `npx eas-cli init` (ghi `extra.eas.projectId` vào `app.json`).
3. Android: tạo dự án Firebase với package `vn.smarthost.app`, tải `google-services.json`, thêm `"googleServicesFile": "./google-services.json"`
   vào `android` trong `app.json`; tạo khóa service account (FCM V1) và nạp bằng `npx eas-cli credentials`. Không commit khóa service account.
4. iPhone: cần tài khoản Apple Developer trả phí; `eas-cli` tự tạo khóa đẩy khi build.
5. Khai báo các biến `EXPO_PUBLIC_*` cho môi trường `preview` và `production` trên EAS (`npx eas-cli env:create`): bản build không đọc `.env` trên máy.
6. `npx eas-cli build --profile preview --platform android` cho ra file APK để cài thử.

## Kiểm tra
`scripts/lib/push-checks.mjs`, `push.test.ts`, `push-device.test.ts`, `push-worker.test.ts`, `push-toggle.test.tsx`, e2e `push.spec.ts`.
