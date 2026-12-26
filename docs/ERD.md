# ERD.md — Homi

Sơ đồ quan hệ của 29 bảng trong schema `public` (sinh từ `backend/supabase/migrations`). Mọi bảng nghiệp vụ có `owner_id`
và khóa ngoại kép `(owner_id, parent_id)`; để sơ đồ dễ đọc, chỉ vẽ khóa ngoại nghiệp vụ.
Chi tiết ràng buộc và RLS: [DATABASE_DESIGN.md](DATABASE_DESIGN.md).

## 1. Danh tính, chủ nhà, nhân viên, gói

```mermaid
erDiagram
  AUTH_USERS ||--|| profiles : "1-1"
  profiles ||--o{ user_roles : has
  profiles ||--o{ employees : "owner_id (employer)"
  profiles |o--o{ employees : "user_id (login)"
  employees ||--o{ employee_assignments : assigned
  properties ||--o{ employee_assignments : scope
  buildings |o--o{ employee_assignments : "optional scope"
  profiles ||--o{ subscriptions : owner
  subscription_plans ||--o{ subscriptions : plan
  profiles ||--o{ owner_verifications : submits

  profiles {
    uuid id PK
    text full_name
    text email
    text phone
  }
  user_roles {
    uuid id PK
    uuid user_id FK
    text role "SUPER_ADMIN|OWNER|MANAGER|STAFF|TENANT"
  }
  employees {
    uuid id PK
    uuid owner_id FK
    uuid user_id FK "null until invite accepted"
    text email
    text role "MANAGER|STAFF"
    text status "invited|active|disabled"
  }
  employee_assignments {
    uuid id PK
    uuid owner_id
    uuid employee_id FK
    uuid property_id FK
    uuid building_id FK "nullable"
  }
  subscription_plans {
    uuid id PK
    text code UK "free|pro|business"
    bigint price_monthly_amount
    int max_properties
    int max_rooms
    int max_employees
  }
  subscriptions {
    uuid id PK
    uuid owner_id FK
    uuid plan_id FK
    text status
  }
  owner_verifications {
    uuid id PK
    uuid owner_id FK
    text status "pending|approved|rejected"
    text_array document_paths
  }
```

## 2. Tài sản, người thuê, hợp đồng

```mermaid
erDiagram
  profiles ||--o{ properties : owns
  properties ||--o{ buildings : contains
  buildings ||--o{ floors : has
  buildings ||--o{ rooms : contains
  floors |o--o{ rooms : "on floor"
  rooms ||--o{ room_qr_codes : "QR"
  profiles ||--o{ tenants : "owner_id"
  profiles |o--o{ tenants : "user_id (portal)"
  rooms ||--o{ rental_contracts : "rented by"
  tenants ||--o{ rental_contracts : "primary tenant"
  rental_contracts ||--|{ contract_tenants : occupants
  tenants ||--o{ contract_tenants : "lives in"

  properties {
    uuid id PK
    uuid owner_id FK
    text name
    text address
    text province
    text status "active|archived"
  }
  buildings {
    uuid id PK
    uuid owner_id
    uuid property_id FK
    text code "unique per property"
    int floors_count
  }
  floors {
    uuid id PK
    uuid building_id FK
    int level "unique per building"
  }
  rooms {
    uuid id PK
    uuid owner_id
    uuid property_id FK
    uuid building_id FK
    uuid floor_id FK
    text code "unique per building"
    bigint base_rent_amount
    text status "vacant|occupied|reserved|maintenance"
  }
  room_qr_codes {
    uuid id PK
    uuid room_id FK
    text token_hash UK
    text purpose
  }
  tenants {
    uuid id PK
    uuid owner_id FK
    uuid user_id FK
    text full_name
    text phone
    text id_number_hash "HMAC, never raw CCCD"
    text id_number_last4
  }
  rental_contracts {
    uuid id PK
    uuid owner_id
    uuid room_id FK
    uuid primary_tenant_id FK
    text contract_no
    date start_date
    date end_date
    bigint rent_amount
    text status "EXCLUDE overlap when active"
  }
  contract_tenants {
    uuid contract_id PK
    uuid tenant_id PK
    bool is_primary
    date left_at
  }
```

## 3. Điện nước, hóa đơn, thanh toán

```mermaid
erDiagram
  properties |o--o{ utility_rates : "rate scope"
  rooms ||--o{ utility_readings : metered
  rooms ||--o{ room_services : uses
  services ||--o{ room_services : "priced by"
  rental_contracts ||--o{ invoices : billed
  rooms ||--o{ invoices : for
  tenants ||--o{ invoices : "billed to"
  invoices ||--|{ invoice_items : lines
  services |o--o{ invoice_items : "service line"
  utility_readings |o--o{ invoice_items : "meter line"
  invoices ||--o{ payments : "paid by"
  payment_webhook_events |o--o{ payments : "from bank event"
  invoices |o--o{ payment_webhook_events : "matched invoice"
  profiles ||--o{ bank_accounts : "receives on"
  rental_contracts ||--o{ handover_reports : "move_in|move_out"
  handover_reports ||--o{ handover_items : equipment
  room_assets |o--o{ handover_items : "checked as"
  rental_contracts ||--o| deposit_settlements : "settled by"
  handover_reports ||--o| deposit_settlements : evidence
  deposit_settlements ||--o{ payments : "method=deposit"

  utility_rates {
    uuid id PK
    uuid property_id FK "null = owner default"
    text utility_type "electricity|water"
    text pricing_model "flat|tiered"
    bigint unit_price_amount
    jsonb tiers
  }
  utility_readings {
    uuid id PK
    uuid room_id FK
    text utility_type
    date period "unique per room+type"
    numeric previous_value
    numeric current_value
    text source "manual|ocr"
  }
  services {
    uuid id PK
    uuid owner_id
    text code
    text pricing_type "fixed|per_person|metered"
    bigint unit_price_amount
  }
  room_services {
    uuid id PK
    uuid room_id FK
    uuid service_id FK
    bigint unit_price_amount "override"
  }
  bank_accounts {
    uuid id PK
    uuid owner_id FK
    text bank_bin
    text account_number
    bool is_default
  }
  invoices {
    uuid id PK
    uuid owner_id
    uuid contract_id FK
    uuid room_id FK
    uuid tenant_id FK
    date period "one live invoice per contract+period"
    text status
    bigint total_amount
    bigint paid_amount "0..total"
    text payment_code UK "SH + 8 chars"
  }
  invoice_items {
    uuid id PK
    uuid invoice_id FK
    text item_type
    bigint amount
  }
  payment_webhook_events {
    uuid id PK
    uuid owner_id FK "resolved from account"
    text provider_event_id "UK with provider"
    bigint amount
    text content
    text match_status
  }
  payments {
    uuid id PK
    uuid owner_id
    uuid invoice_id FK
    uuid webhook_event_id FK
    bigint amount
    text method "bank_transfer|cash|other"
    text status "confirmed|reversed"
    text idempotency_key "UK per owner"
  }
```

## 4. Vận hành, nhật ký, AI

```mermaid
erDiagram
  rooms ||--o{ maintenance_requests : "reported for"
  tenants |o--o{ maintenance_requests : "reported by"
  employees |o--o{ maintenance_requests : "assigned to"
  profiles ||--o{ notifications : receives
  profiles ||--o{ ai_conversations : "chats (user_id)"
  ai_conversations ||--o{ ai_messages : contains

  maintenance_requests {
    uuid id PK
    uuid owner_id
    uuid room_id FK
    uuid tenant_id FK
    uuid assigned_employee_id FK
    text category
    text priority
    text status
    text_array photo_paths
  }
  notifications {
    uuid id PK
    uuid recipient_user_id FK
    text type
    text channel
    text status
    timestamptz read_at
  }
  audit_logs {
    bigint id PK
    uuid owner_id
    uuid actor_id
    text action "table.op"
    jsonb before
    jsonb after
  }
  ai_conversations {
    uuid id PK
    uuid owner_id
    uuid user_id FK
  }
  ai_messages {
    uuid id PK
    uuid conversation_id FK
    text role "user|assistant|tool"
    text content
  }
```
