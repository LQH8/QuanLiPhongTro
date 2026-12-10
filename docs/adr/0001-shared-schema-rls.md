# ADR-0001: Shared schema + `owner_id` + RLS cho multi-tenant

**Ngày:** 2026-12-07 (sửa đổi từ bản dùng `org_id`) · **Trạng thái:** Accepted

## Bối cảnh
SmartHost AI phục vụ nhiều chủ nhà (OWNER) trên một hệ thống. Dữ liệu của mỗi chủ nhà phải cách ly tuyệt đối;
người thuê (TENANT) chỉ thấy dữ liệu của chính mình. Đề bài liệt kê các bảng nghiệp vụ không có bảng "organization".

## Quyết định
- Một schema `public` dùng chung; mọi bảng nghiệp vụ có `owner_id uuid not null references profiles(id)` — khóa cách ly.
- MANAGER/STAFF gắn với OWNER qua `employees` + `employee_assignments` (phạm vi khu trọ/tòa nhà).
- TENANT truy cập qua `tenants.user_id` và `contract_tenants`.
- Postgres RLS bật trên mọi bảng; helper `security definer` trong schema `private`
  (`has_owner_access`, `can_access_property`, `my_tenant_ids`, `is_super_admin`).

## Phương án đã cân nhắc
| Phương án | Lý do không chọn |
|---|---|
| Bảng `organizations` + `org_id` | Thêm một khái niệm không có trong đặc tả; mỗi OWNER = một doanh nghiệp là đủ cho v1 |
| Schema/DB riêng mỗi chủ nhà | Supabase 1 project = 1 DB; vận hành và migration phức tạp |

## Hệ quả
- Không hỗ trợ nhiều đồng chủ sở hữu cho một doanh nghiệp ở v1 (có thể thêm bảng tổ chức sau bằng ADR mới).
- Bắt buộc test cross-owner / cross-tenant trong CI; không bao giờ tắt RLS để sửa lỗi.
- `owner_id` luôn suy ra từ session phía server, không nhận từ client.
