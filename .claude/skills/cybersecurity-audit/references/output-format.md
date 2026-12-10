# Audit Output Format — SmartHost AI

Mẫu tài liệu kết quả audit. Lưu tại `docs/security/audit-YYYY-MM-DD.md`.

```markdown
# Security Audit — SmartHost AI

- Ngày: YYYY-MM-DD
- Phạm vi: (toàn hệ thống / module / PR #…) · commit `<sha>`
- Môi trường kiểm tra: local / staging (không dùng production)
- Phương pháp: OWASP Top 10:2021 checklist, threat model STRIDE, review code, `npm audit`, truy vấn kiểm tra RLS

## Tóm tắt
| Mức độ | Số lượng | Đã sửa |
|---|---|---|
| Critical | 0 | 0 |
| High | 0 | 0 |
| Medium | 0 | 0 |
| Low | 0 | 0 |
| Info | 0 | — |

Kết luận release: Chặn nếu còn Critical/High chưa sửa.

## Findings

### [SEC-001] <Tiêu đề ngắn>
- Mức độ: High · OWASP: A01 Broken Access Control · Trạng thái: Open / Fixed / Accepted risk
- Vị trí: `frontend/web/src/modules/invoices/actions.ts:42`
- Mô tả: …
- Tái hiện:
  1. Đăng nhập user chủ nhà A (staging).
  2. Gửi request …
  3. Kết quả: nhận được dữ liệu invoice chủ nhà B.
- Tác động: …
- Khắc phục đề xuất: … (skill phụ trách: multi-tenant-security)
- Kiểm tra sau sửa: test `backend/supabase/tests/rls_invoices.test.sql` case "…"

## Ngoài phạm vi / chưa kiểm tra
- …

## Phụ lục
- `npm audit --prod` (rút gọn) · kết quả truy vấn RLS · secret đã che (`****`)
```

## Thang mức độ
| Mức | Tiêu chí |
|---|---|
| Critical | Truy cập/sửa dữ liệu chủ nhà khác, chiếm tiền/tài khoản ngân hàng, lộ secret/service-role key, RCE |
| High | Lộ PII (CCCD), vượt quyền trong cùng chủ nhà (staff → tài chính), webhook giả mạo được, XSS lưu trữ |
| Medium | Thiếu rate limit endpoint tốn kém, thiếu header bảo mật, lỗi lộ thông tin nội bộ |
| Low | Cấu hình chưa tối ưu, log thiếu trường, dependency có lỗ hổng không khai thác được |
| Info | Khuyến nghị cải thiện |
