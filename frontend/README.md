# Frontend — giao diện

| Thư mục | Là gì | Chạy |
|---|---|---|
| `web/` | Website Next.js: trang giới thiệu, chủ nhà (`/dashboard`), người thuê (`/portal`), quản trị (`/admin`) | `npm run dev:web` |
| `mobile/` | App Expo cho iOS / Android | `npm run dev:mobile` |

Next.js là framework full-stack: ngoài giao diện, `web/` còn có phần chạy phía server
(Server Actions `actions.ts`, webhook SePay và cron trong `web/src/app/api/`). Phần này gọi sang `backend/api`.
Mọi dữ liệu đọc/ghi đi qua `@smarthost/api-client` (`backend/api`) — giao diện không truy vấn database trực tiếp.
