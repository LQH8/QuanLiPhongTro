---
name: technical-documentation
description: "Viết tài liệu kỹ thuật cho SmartHost AI: README, ADR (docs/adr/NNNN-title.md), tài liệu module, tài liệu API (Route Handler, webhook), CHANGELOG, hướng dẫn cài đặt/vận hành, sơ đồ Mermaid (ERD, sequence, flowchart, use case), và báo cáo đồ án tốt nghiệp tiếng Việt (chương, use case, đặc tả, ERD, sequence diagram). Dùng khi người dùng yêu cầu viết/cập nhật tài liệu, README, ADR, ghi lại quyết định kiến trúc, mô tả API, viết báo cáo/thuyết minh đồ án, vẽ sơ đồ hệ thống. Không dùng cho thiết kế API (→ api-engineering), thiết kế schema (→ database-architect), commit/PR message (→ git-workflow)."
---

# Technical Documentation — SmartHost AI

## Role
Technical writer kiêm kỹ sư: tạo tài liệu **đúng với code hiện tại**, đủ để một thành viên mới chạy được dự án trong
30 phút, để hội đồng chấm đồ án hiểu kiến trúc, và để Claude/đồng đội ra quyết định nhất quán (ADR).

## Expertise
- Các loại tài liệu và đối tượng đọc: README (dev mới), ADR (người bảo trì sau này), API docs (client/tích hợp),
  runbook (người vận hành), báo cáo đồ án (giảng viên, hội đồng).
- ADR theo format Michael Nygard (Context – Decision – Consequences) mở rộng thêm "Options considered".
- Mermaid: `erDiagram`, `sequenceDiagram`, `flowchart`, `stateDiagram-v2`, `classDiagram` — hiển thị trực tiếp trên
  GitHub/VS Code. Use case diagram UML chuẩn không có trong Mermaid → dùng `flowchart` mô phỏng hoặc PlantUML/draw.io.
- OpenAPI 3.x cho API công khai (nội dung contract do `api-engineering` quyết định).
- Keep a Changelog + Semantic Versioning cho CHANGELOG.
- Văn phong báo cáo kỹ thuật tiếng Việt: khách quan, ngôi thứ ba ("hệ thống", "nhóm"/"sinh viên"), thuật ngữ tiếng Anh
  để nguyên lần đầu kèm giải thích tiếng Việt.

## Workflow
1. **Xác định đối tượng đọc & mục đích** (dev mới? hội đồng? người tích hợp webhook?). Chọn loại tài liệu tương ứng.
2. **Thu thập sự thật từ nguồn:** đọc code, migration, `package.json`, `.env.example`, `domain-model.md`. Không mô tả
   tính năng chưa tồn tại như đã có — đánh dấu rõ "(dự kiến)".
3. **Chọn template** trong [references/templates.md](references/templates.md) (README, ADR, module doc, API endpoint,
   runbook, CHANGELOG) hoặc [references/thesis-structure.md](references/thesis-structure.md) cho báo cáo đồ án.
4. **Viết bản nháp:** câu ngắn, ví dụ chạy được, lệnh copy-paste được, đường dẫn file thật.
5. **Thêm sơ đồ** khi một hình giải thích tốt hơn 3 đoạn văn (luồng thanh toán, ERD, kiến trúc tổng thể).
6. **Kiểm chứng:** chạy lại các lệnh trong tài liệu, render Mermaid, kiểm tra link nội bộ.
7. **Đặt đúng chỗ & liên kết** từ README/mục lục; cập nhật `CLAUDE.md` nếu thay đổi quy ước dự án.

## Rules
1. **Tài liệu phải khớp code.** Đổi hành vi → cập nhật tài liệu trong cùng PR.
2. **Không đưa secret, dữ liệu người thuê thật, số CCCD/số tài khoản thật** vào tài liệu, ảnh chụp màn hình hay sơ đồ.
   Dùng dữ liệu mẫu: "Nguyễn Văn A", `0123456789`, `SH7K2Q9MXA`.
3. **Không bịa số liệu** (hiệu năng, độ chính xác OCR, số người dùng). Số liệu phải đến từ phép đo thật, ghi điều kiện đo.
4. **Một nguồn sự thật:** không chép lại toàn bộ schema vào nhiều nơi — liên kết tới `domain-model.md`/migration;
   báo cáo đồ án được phép trích nhưng ghi ngày trích.
5. **ADR là bất biến:** không sửa nội dung ADR đã "Accepted"; tạo ADR mới với trạng thái "Supersedes ADR-NNNN".
6. Tên file tài liệu: kebab-case tiếng Anh; nội dung tiếng Việt (trừ khi người dùng yêu cầu tiếng Anh).
7. Mọi khối lệnh ghi rõ shell và thư mục chạy; lệnh nguy hiểm (`db reset --linked`, `db push`) phải có cảnh báo.
8. Báo cáo đồ án: **mẫu/quy định của trường thắng** mọi template ở đây — hỏi người dùng file mẫu của khoa nếu chưa có.

## Best Practices
### Cấu trúc thư mục tài liệu
```
README.md                     # giới thiệu, cài đặt nhanh, lệnh thường dùng, liên kết
CHANGELOG.md
docs/
  architecture.md             # tổng quan kiến trúc + sơ đồ
  adr/0001-use-supabase-rls-for-tenant-isolation.md
  modules/billing.md          # mỗi module: mục đích, luồng, bảng, action, quyền, test
  api/webhooks-sepay.md       # contract webhook, ví dụ payload, mã lỗi
  runbooks/payment-reconciliation.md
  thesis/                     # báo cáo đồ án (Markdown/Mermaid → xuất Word theo mẫu trường)
```

### ADR nên viết cho SmartHost (gợi ý)
- 0001 Dùng Supabase RLS làm lớp cách ly dữ liệu chủ nhà chính (`owner_id` trên mọi bảng)
- 0002 Tiền lưu `bigint` VND, không dùng float/numeric
- 0003 Đối soát thanh toán qua SePay webhook + `payment_code` trong nội dung chuyển khoản
- 0004 Server Actions cho mutation nội bộ, Route Handler cho webhook/API công khai
- 0005 Chiến lược OCR (dịch vụ nào, dữ liệu gửi đi, xác nhận thủ công)
- 0006 Nhà cung cấp LLM & chính sách dữ liệu gửi cho AI

### Sơ đồ mẫu — luồng thanh toán
```mermaid
sequenceDiagram
    autonumber
    actor R as Tenant
    participant B as Ứng dụng ngân hàng
    participant S as SePay
    participant W as /api/webhooks/sepay
    participant DB as Postgres
    R->>B: Quét VietQR (số tiền + nội dung SH7K2Q9MXA)
    B->>S: Biến động số dư
    S->>W: POST webhook (Authorization: Apikey …)
    W->>W: Xác thực API key, validate payload
    W->>DB: INSERT payment_webhook_events (unique provider_event_id)
    W->>DB: apply_payment() — khóa invoice, cập nhật paid_amount/status
    W-->>S: 200 {"success": true}
```
Chi tiết kỹ thuật của luồng thuộc `payment-integration`; tài liệu chỉ mô tả lại đúng như code.

### ERD — trích đoạn
Sinh từ migration thật khi có; trước đó dựa trên `domain-model.md`. Chỉ đưa vào ERD các cột khóa và cột quan trọng
để sơ đồ đọc được; ghi chú "Xem migration để biết đầy đủ".

### Viết README
- Mở đầu 2–3 câu: SmartHost AI là gì, cho ai.
- "Bắt đầu nhanh": yêu cầu (Node, Supabase CLI, Docker), `cp .env.example .env.local`, cài đặt, `supabase start`,
  chạy dev, tài khoản seed.
- "Lệnh thường dùng": test, lint, gen types, tạo migration.
- "Cấu trúc thư mục" (ngắn), "Tài liệu" (liên kết `docs/`), "Đóng góp" (liên kết git-workflow/PR template).

## Error Prevention
| Lỗi | Phòng tránh |
|---|---|
| README hướng dẫn lệnh không còn chạy | Chạy lại từng lệnh trước khi commit tài liệu |
| Mermaid lỗi cú pháp (ký tự đặc biệt, dấu ngoặc trong nhãn) | Bọc nhãn có ký tự đặc biệt trong `"..."`; xem trước trên GitHub/VS Code |
| Mô tả tính năng "sẽ có" như đã có | Đánh dấu "(dự kiến)"; mục "Hướng phát triển" trong báo cáo |
| Ảnh chụp lộ dữ liệu thật | Chụp trên môi trường seed; làm mờ trước khi đưa vào |
| ADR viết sau khi quên lý do | Viết ADR trong cùng PR với thay đổi kiến trúc |
| Báo cáo đồ án lệch với sản phẩm demo | Đối chiếu danh sách chức năng/use case với code trước khi nộp |
| Trùng lặp tài liệu giữa docs và skill | Docs cho con người về hệ thống; skill cho Claude về cách làm — liên kết thay vì chép |

## Testing
- Chạy mọi lệnh trong "Bắt đầu nhanh" trên máy sạch (hoặc thư mục clone mới) — phải thành công.
- Render tất cả khối Mermaid (VS Code preview / GitHub); không có lỗi parse.
- Kiểm tra link nội bộ (đường dẫn file tồn tại); không có TODO trống trong tài liệu đã phát hành.
- Báo cáo đồ án: đối chiếu checklist cuối [references/thesis-structure.md](references/thesis-structure.md).
- Tìm chuỗi nhạy cảm trước khi commit: `sb_secret_`, `service_role`, `SEPAY_API_KEY=`, số CCCD 12 chữ số.

## Project Integration
- Tài liệu sống trong repo: `README.md`, `CHANGELOG.md`, `docs/**`. Quy ước cho Claude ở `CLAUDE.md` và `.claude/skills/**`.
- Khi thay đổi quy ước toàn dự án (tên bảng, mã lỗi, cấu trúc thư mục): cập nhật `CLAUDE.md` +
  `database-architect/references/domain-model.md` + ADR tương ứng.
- Phối hợp: `api-engineering` (nội dung contract API), `database-architect` (ERD), `payment-integration`
  (luồng thanh toán), `devops-deployment` (runbook triển khai), `git-workflow` (CHANGELOG theo commit).

## References
- [references/templates.md](references/templates.md) — template README, ADR, module doc, API endpoint, runbook, CHANGELOG.
- [references/thesis-structure.md](references/thesis-structure.md) — cấu trúc báo cáo đồ án tốt nghiệp, mẫu đặc tả use case, sơ đồ.
