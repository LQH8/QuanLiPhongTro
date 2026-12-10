# Runbook — SmartHost AI

Mọi bước có ký hiệu ⚠ là thao tác cần xin phép người dùng trước khi thực hiện (CLAUDE.md).

## 1. Deploy mới gây lỗi (code)
1. Xác nhận: log Vercel, Sentry, `/api/health`.
2. ⚠ Rollback code: promote deployment production trước đó trên Vercel (Instant Rollback — xác minh) hoặc revert commit
   và deploy lại.
3. Nếu migration đi kèm theo kiểu expand → code cũ vẫn chạy được, không cần rollback DB.
4. Viết regression test, sửa, deploy lại.

## 2. Migration lỗi
- Migration fail giữa chừng: CLI chạy mỗi file migration trong transaction → kiểm tra trạng thái bằng
  `supabase migration list` (xác minh hành vi transaction của CLI).
- Migration đã áp dụng nhưng sai: ⚠ viết **migration bù** mới; không sửa file cũ, không xóa dòng trong bảng lịch sử
  migration trừ khi hiểu rõ (`supabase migration repair` — xác minh, ⚠).
- Mất dữ liệu: dừng ghi (bảo trì), ⚠ khôi phục theo §5.

## 3. Webhook SePay lỗi hàng loạt
1. Kiểm tra log route `/api/webhooks/sepay` (401 → sai key; 400 → đổi payload; 5xx → DB).
2. SePay sẽ retry trong một khoảng thời gian (xác minh) — sửa nhanh, giao dịch sẽ được gửi lại; nhờ idempotency không trùng.
3. Giao dịch bị mất sau thời gian retry: đối soát với lịch sử giao dịch trên SePay (dashboard/API — xác minh), nhập bù
   bằng công cụ admin (vẫn qua `processSepayWebhook`, giữ `provider_event_id` gốc).
4. Thông báo owner các hóa đơn bị chậm cập nhật.

## 4. Lộ secret
1. ⚠ Rotate ngay: Supabase secret key / SePay API key / CRON_SECRET / AI key.
2. Cập nhật Vercel env + GitHub Secrets → redeploy.
3. Kiểm tra log truy cập bất thường trong khoảng thời gian lộ (Supabase logs, audit_logs, payment_webhook_events).
4. Nếu secret nằm trong git history: rotate là bắt buộc (xóa history không đủ). Ghi biên bản sự cố.
5. Nếu dữ liệu cá nhân có thể đã bị lộ → quy trình thông báo theo quy định bảo vệ dữ liệu cá nhân (cybersecurity-audit).

## 5. Khôi phục database
- Gói Supabase có backup hằng ngày; PITR là add-on (xác minh theo gói hiện tại).
- ⚠ Khôi phục vào **project mới** trước để kiểm tra, rồi mới quyết định khôi phục production (khôi phục tại chỗ ghi đè
  dữ liệu phát sinh sau thời điểm backup — đặc biệt nguy hiểm với `payment_webhook_events`/`payments`).
- Sau khôi phục: đối soát lại toàn bộ giao dịch SePay từ thời điểm backup.
- Backup logic bổ sung (tự quản): `supabase db dump` định kỳ lưu nơi an toàn, mã hóa (xác minh cờ lệnh).

## 6. Cron thất bại
- Endpoint idempotent → chạy lại thủ công bằng `curl -H "Authorization: Bearer $CRON_SECRET" https://<domain>/api/cron/<job>`
  (⚠ trên production).
- Kiểm tra lịch UTC vs giờ VN.

## 7. Checklist release
- [ ] CI xanh, PR đã review
- [ ] Migration đã áp dụng staging, smoke test staging ok
- [ ] Env mới đã khai báo trên Vercel (Preview + Production)
- [ ] ⚠ Người dùng phê duyệt `db push` production
- [ ] Deploy production, smoke test production
- [ ] Ghi lại commit, migration, người phê duyệt, thời gian
