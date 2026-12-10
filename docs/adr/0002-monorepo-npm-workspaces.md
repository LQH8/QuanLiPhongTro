# ADR-0002: Monorepo npm workspaces, package dùng chung xuất mã nguồn TypeScript

**Ngày:** 2026-12-07 · **Trạng thái:** Accepted

## Bối cảnh
Website và Mobile App phải dùng chung kiểu dữ liệu, validation và nghiệp vụ. Máy phát triển có Node 22 + npm,
không có pnpm, Docker hay Supabase CLI cài sẵn.

## Quyết định
- npm workspaces: `frontend/*` (web, mobile), `backend/api` (api-client) và `packages/*` (config, types, schemas, shared).
  *Cập nhật 2026-12-09:* trước đây là `apps/*` + `packages/api-client` + `supabase/`; đã dời sang `frontend/` và
  `backend/` (`backend/api`, `backend/supabase`) để dễ nhận biết. Tên package `@smarthost/*` giữ nguyên.
- Package dùng chung không build: `exports` trỏ thẳng `./src/index.ts`. Next.js biên dịch qua `transpilePackages`;
  Metro (Expo) bundle trực tiếp.
- Một phiên bản React duy nhất (`19.3.0`, theo Expo SDK 58) cho cả web và mobile để tránh hai bản React trong `node_modules` hoisted.
- Thêm thư viện native cho mobile bằng `npx expo install`; nếu npm báo lỗi workspace, ghi phiên bản vào
  `frontend/mobile/package.json` rồi `npm install` ở root.

## Phương án đã cân nhắc
pnpm/Turborepo (cần cài thêm, cấu hình Metro cho symlink); build package ra `dist` (thêm bước, dễ lệch bản).

## Hệ quả
- Một `package-lock.json` ở root; không chạy `npm install` song song.
- Lỗi type trong package làm hỏng cả web lẫn mobile → `npm run typecheck` ở root trước khi merge.
