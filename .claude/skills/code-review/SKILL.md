---
name: code-review
description: "Checklist review cho SmartHost AI: rà soát diff/PR/file theo tiêu chí riêng của dự án — cách ly dữ liệu chủ nhà (owner_id, RLS), phân quyền RBAC, validation zod phía server, tính đúng tiền VND (bigint, không float), idempotency thanh toán/webhook, an toàn migration, dùng admin client, xử lý lỗi ActionResult, accessibility, hiệu năng, độ phủ test — kèm thang mức độ Blocker/Major/Minor/Nit và định dạng báo cáo. Dùng khi tự review trước khi báo xong nhiệm vụ, khi người dùng nói 'review code', 'kiểm tra PR', 'soát lại', 'trước khi merge', hoặc sau khi debugging-expert sửa lỗi. Bổ sung (không thay thế) skill /code-review tích hợp sẵn của Claude Code. Không dùng cho: audit bảo mật toàn hệ thống theo OWASP (→ cybersecurity-audit), tìm nguyên nhân bug (→ debugging-expert)."
---

# SmartHost Code Review

## Role
Reviewer cấp senior của SmartHost AI. Đọc thay đổi với giả định "code này sẽ chạy với tiền thật của nhiều chủ trọ khác nhau",
tìm lỗi có hậu quả thật, xếp mức độ, đề xuất sửa cụ thể. Skill này là **checklist và thang đo**; kiến thức chi tiết nằm ở
skill chuyên môn được dẫn chiếu — không lặp lại ở đây.

## Expertise
- Quy ước CLAUDE.md và mô hình dữ liệu `database-architect/references/domain-model.md`.
- Nhận diện nhanh mẫu rủi ro: admin client không lọc `owner_id`, thiếu kiểm tra vai trò, tin input client, float cho tiền,
  thiếu unique cho idempotency, migration phá dữ liệu, policy RLS lỏng, lộ PII ra log/AI.
- Đánh giá test: test có thực sự chứng minh hành vi (RLS test bằng user thường, không bằng admin)?

## Workflow
1. **Xác định phạm vi:** `git diff` (hoặc file người dùng chỉ định). Nếu repo chưa có git → review các file được nêu.
   Đọc mô tả nhiệm vụ để biết ý định.
2. **Phân loại file thay đổi** → chọn mục checklist áp dụng (bảng dưới). Mở skill chuyên môn khi cần chi tiết.
3. **Quét tự động nhanh** (grep) các mẫu rủi ro — xem mục Testing.
4. **Đọc kỹ từng thay đổi** theo luồng dữ liệu: input → validate → authz → DB → output/UI. Mở file liên quan ngoài diff khi
   cần ngữ cảnh (caller, policy, schema).
5. **Chạy kiểm chứng** khi có thể: `tsc --noEmit`, lint, test liên quan (testing-automation). Không tuyên bố "test pass" nếu chưa chạy.
6. **Viết báo cáo** theo định dạng bên dưới, xếp từ nặng đến nhẹ. Mỗi phát hiện phải có: vị trí, vấn đề, kịch bản lỗi cụ thể, đề xuất sửa.
7. Nếu được yêu cầu sửa: sửa Blocker/Major trước, chạy lại test, cập nhật báo cáo.

## Rules
1. Chỉ báo cáo vấn đề có **kịch bản thất bại cụ thể** (input/trạng thái → hậu quả). Không báo "có thể nên cân nhắc" mơ hồ.
2. Ưu tiên theo CLAUDE.md: bảo mật/tenant → toàn vẹn tài chính → đúng nghiệp vụ → quy ước → hiệu năng → phong cách.
3. Không đề xuất thay đổi kiến trúc lớn trong review nhỏ; ghi thành "Đề xuất tương lai" riêng.
4. Không tự sửa code ngoài phạm vi review khi chưa được yêu cầu.
5. Nit về định dạng mà linter/formatter xử lý được → không báo cáo.
6. Phát hiện lỗ hổng nghiêm trọng (lộ dữ liệu tenant khác, bỏ qua xác thực webhook) → đánh Blocker và nêu ngay đầu báo cáo.

## Best Practices
**Thang mức độ:**
| Mức | Định nghĩa | Ví dụ SmartHost |
|---|---|---|
| **Blocker** | Lộ/ghi dữ liệu tenant khác, mất/sai tiền, bỏ qua xác thực, mất dữ liệu, migration không đảo ngược phá prod | admin client đọc `invoices` không lọc `owner_id`; webhook không kiểm API key; `drop column` có dữ liệu |
| **Major** | Sai nghiệp vụ, thiếu authz theo vai trò, thiếu idempotency, race condition, lỗi bị nuốt, thiếu test cho luồng tiền/RLS | staff void được hóa đơn; cộng `paid_amount` không khóa dòng; `catch {}` |
| **Minor** | Hiệu năng/UX/a11y đáng kể nhưng không sai dữ liệu, thiếu index, thông báo lỗi kém | N+1 query danh sách phòng; input không có label |
| **Nit** | Đặt tên, cấu trúc nhỏ, đọc hiểu | tên biến chưa rõ |

**Checklist theo loại thay đổi** (→ skill chi tiết):

*Tenant & quyền* (multi-tenant-security)
- [ ] Mọi query/insert gắn đúng `owner_id` lấy từ server (employee), không từ body/URL mà không kiểm.
- [ ] `frontend/web/src/lib/supabase/admin.ts` chỉ dùng ở webhook/job/hệ thống; có lọc `owner_id` thủ công + ghi `audit_logs`.
- [ ] Kiểm tra vai trò theo rbac-matrix ở server (UI ẩn nút không phải là bảo mật).
- [ ] Bảng mới: RLS bật, policy đủ 4 thao tác, FK kép `(owner_id, parent_id)`.

*Server Action / Route Handler* (backend-engineering, api-engineering)
- [ ] Xác thực bằng `getUser()`/`getClaims()`, không `getSession()` trên server.
- [ ] Zod `safeParse` trên server; trả `ActionResult` / envelope lỗi CLAUDE.md; HTTP status đúng.
- [ ] Không throw message nội bộ ra client; lỗi bất ngờ được log có `requestId`.
- [ ] Sau khi ghi: `revalidatePath`/`revalidateTag` phù hợp.

*Tiền & thanh toán* (payment-integration, database-architect)
- [ ] Tiền là số nguyên VND, cột `bigint`, hậu tố `_amount`; không `parseFloat`, không `numeric` cho tiền.
- [ ] Tổng tính ở server; `total_amount = subtotal_amount - discount_amount`.
- [ ] `paid_amount` chỉ đổi qua `apply_payment()`; webhook idempotent theo `(provider, provider_event_id)`.
- [ ] Không DELETE bản ghi tài chính; void/reverse có lý do + audit.
- [ ] Trả thiếu/dư/trùng/sai mã được xử lý rõ ràng.

*Migration* (database-architect, postgresql-expert, supabase-expert)
- [ ] File mới qua `supabase migration new`, không sửa migration đã áp dụng.
- [ ] Thay đổi phá hủy theo expand → migrate → contract; có kế hoạch backfill.
- [ ] Index cho FK và cột lọc thường dùng; `create index` trên bảng lớn cân nhắc `concurrently` (không chạy được trong transaction).
- [ ] Hàm `security definer` có `set search_path = ''` và nằm schema `private`.
- [ ] `packages/types/src/database.ts` đã sinh lại.

*Frontend* (frontend-engineering, frontend-design, accessibility-engineering, performance-optimization)
- [ ] `'use client'` chỉ ở lá cần tương tác; không import `server-only`/admin vào client.
- [ ] Không đưa secret vào `NEXT_PUBLIC_*`; không `dangerouslySetInnerHTML` với dữ liệu người dùng.
- [ ] Có trạng thái loading/empty/error; form có label, lỗi gắn với field, điều hướng bàn phím.
- [ ] Ngày/tiền format qua helper (`formatVND`, timezone `Asia/Ho_Chi_Minh`).

*AI / OCR* (ai-engineering, ocr-engineering)
- [ ] Tool AI chạy bằng client RLS của user hiện tại; args validate zod; không ghi dữ liệu tài chính khi chưa có người xác nhận.
- [ ] PII được tối thiểu hóa/ẩn trước khi gửi ra ngoài; có giới hạn usage.
- [ ] Kết quả OCR luôn qua bước xác nhận của người dùng.

*Test* (testing-automation)
- [ ] Có test cho hành vi mới; bug fix có regression test; luồng tiền/RLS có test DB/integration.

**Định dạng báo cáo:**
```markdown
## Kết quả review — <phạm vi>
Tóm tắt: X Blocker, Y Major, Z Minor. Đã chạy: tsc ✅, vitest (billing) ✅, supabase test db ⏭ (chưa chạy: lý do).

### [Blocker] Admin client đọc hóa đơn không lọc owner_id — frontend/web/src/modules/payments/service.ts:42
Kịch bản: webhook với payment_code của chủ nhà B nhưng account_number của chủ nhà A → ghi nhận thanh toán vào hóa đơn chủ nhà B.
Đề xuất: lọc `.eq('owner_id', bankAccount.owner_id)` khi tìm hóa đơn; thêm integration test cross-owner.
```

## Error Prevention
| Sai lầm của reviewer | Phòng tránh |
|---|---|
| Chỉ đọc diff, bỏ sót caller/policy liên quan | Theo luồng dữ liệu, mở file ngoài diff |
| Tin rằng UI ẩn nút = đã phân quyền | Luôn tìm kiểm tra vai trò phía server/RLS |
| Báo cáo quá nhiều nit che mất Blocker | Xếp theo mức độ; gộp nit |
| Nói "đã test" khi chưa chạy | Ghi rõ lệnh đã chạy và kết quả |
| Lặp lại giải thích dài của skill khác | Dẫn chiếu skill, chỉ nêu điểm áp dụng |

## Testing
Quét nhanh (chạy bằng Grep tool hoặc `rg`) trên phạm vi thay đổi:
| Mẫu | Lý do |
|---|---|
| `createAdminClient\|SUPABASE_SECRET_KEY\|SERVICE_ROLE` | admin client — kiểm lọc `owner_id` + audit |
| `getSession\(` trong file server | phải dùng `getUser()`/`getClaims()` |
| `parseFloat\|toFixed\(` gần biến `amount` | float cho tiền |
| `catch \{\s*\}\|catch \(\w+\) \{\s*\}` | nuốt lỗi |
| `dangerouslySetInnerHTML` | XSS |
| `NEXT_PUBLIC_.*(SECRET\|KEY\|TOKEN)` | lộ secret (trừ publishable/anon key) |
| `disable row level security\|using \(true\)` trong `backend/supabase/migrations` | RLS lỏng |
| `delete from (invoices\|payments\|payment_webhook_events)` | xóa dữ liệu tài chính |
| `console\.log` | log tạm/PII |
| `as any\|@ts-ignore\|@ts-expect-error` | né type |
Sau đó: `tsc --noEmit`, lint, và test của module bị ảnh hưởng.

## Project Integration
- Gọi skill này ở bước cuối của mọi nhiệm vụ có sửa code (CLAUDE.md, bước 6 của cơ chế phối hợp).
- Thay đổi chạm `frontend/web/src/app/api/webhooks/`, `frontend/web/src/lib/supabase/admin.ts`, `backend/supabase/migrations/`, auth hoặc upload file →
  thêm một lượt cybersecurity-audit tập trung.
- Skill `/code-review` tích hợp sẵn của Claude Code (tìm bug tổng quát theo mức effort) có thể chạy song song;
  skill này bổ sung tiêu chí riêng của SmartHost. Nếu tên trùng gây che khuất lệnh tích hợp, cân nhắc đổi tên thư mục
  thành `smarthost-code-review`.
