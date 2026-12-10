# RAG trên Supabase pgvector

Migration và chi tiết index do database-architect / postgresql-expert duyệt; RLS do multi-tenant-security.
Cú pháp pgvector phụ thuộc phiên bản extension — xác minh với tài liệu Supabase/pgvector.

## Schema (khớp domain-model: `kb_documents`, `kb_chunks`)
```sql
create extension if not exists vector with schema extensions;

create table public.kb_documents (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete restrict,
  title text not null,
  source_file_id uuid references public.files(id),
  audience text not null default 'STAFF' check (audience in ('STAFF', 'TENANT')), -- tài liệu nào người thuê được hỏi
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_id, id)
);

create table public.kb_chunks (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  document_id uuid not null,
  chunk_index int not null,
  content text not null,
  token_count int,
  embedding extensions.vector(1024) not null,  -- N = EMBEDDING_DIM của model đã chọn
  created_at timestamptz not null default now(),
  foreign key (owner_id, document_id) references public.kb_documents(owner_id, id) on delete cascade,
  unique (document_id, chunk_index)
);

create index kb_chunks_embedding_hnsw on public.kb_chunks using hnsw (embedding extensions.vector_cosine_ops);
create index kb_chunks_owner_idx on public.kb_chunks (owner_id);
alter table public.kb_documents enable row level security;
alter table public.kb_chunks enable row level security;
```
`on delete cascade` ở đây chấp nhận được vì chunk là dữ liệu dẫn xuất (không phải dữ liệu tài chính).

## Hàm truy vấn — `security invoker` để RLS của người gọi áp dụng
```sql
create or replace function public.match_kb_chunks(
  query_embedding extensions.vector(1024),
  match_count int default 8,
  min_similarity float default 0.5
) returns table (id uuid, document_id uuid, content text, similarity float)
language sql stable security invoker set search_path = ''
as $$
  select c.id, c.document_id, c.content, 1 - (c.embedding operator(extensions.<=>) query_embedding) as similarity
  from public.kb_chunks c
  where 1 - (c.embedding operator(extensions.<=>) query_embedding) >= min_similarity
  order by c.embedding operator(extensions.<=>) query_embedding
  limit least(match_count, 20);
$$;
```
Gọi bằng client của user: `supabase.rpc('match_kb_chunks', { query_embedding, match_count: 8 })`.
Lưu ý: điều kiện `where` theo similarity có thể làm index HNSW kém hiệu quả với lọc — đo bằng `EXPLAIN ANALYZE`.

## Chọn embedding
| Lựa chọn | Ưu | Nhược |
|---|---|---|
| Voyage AI (model đa ngôn ngữ) | chất lượng tốt, được Anthropic khuyến nghị | thêm provider, dữ liệu ra nước ngoài |
| Supabase `gte-small` trong Edge Function | không cần provider ngoài, miễn phí | 384 chiều, huấn luyện chủ yếu tiếng Anh — kém cho tiếng Việt |
| Provider khác (OpenAI, Google…) | phổ biến | thêm provider, kiểm tra điều khoản dữ liệu |
Tên model, số chiều, giới hạn input: xác minh với tài liệu chính thức. Lưu `EMBEDDING_MODEL` + `EMBEDDING_DIM` trong env;
kiểm tra `embedding.length === EMBEDDING_DIM` trước khi insert.

## Ingest
1. Upload file vào bucket `kb-uploads` (`{owner_id}/kb/{uuid}.pdf`), insert `files` + `kb_documents`.
2. Job nền (Edge Function hoặc Route Handler được gọi bởi job) trích text, chuẩn hóa NFC, bỏ header/footer lặp.
3. Chunk theo cấu trúc (tiêu đề/điều khoản) ~300–800 token, overlap ~10–15%; giữ tiêu đề mục trong mỗi chunk.
4. Embed theo lô, insert `kb_chunks`. Job dùng admin client → **bắt buộc** gắn `owner_id` của document, ghi audit.
5. Cập nhật tài liệu = xóa chunk cũ của document + ingest lại (trong transaction).

## Truy vấn & dựng prompt
1. Chuẩn hóa câu hỏi (NFC, trim), embed.
2. `match_kb_chunks` (top 8) — tùy chọn hybrid: thêm full-text (`to_tsvector('simple', unaccent(content))`) và trộn RRF.
3. Đưa chunk vào prompt trong `<document id="..." title="...">…</document>`, kèm hướng dẫn trích nguồn.
4. Không có chunk đủ ngưỡng → trả lời "Không tìm thấy trong tài liệu của nhà trọ" thay vì để model tự trả lời.
5. Người thuê (portal) chỉ truy vấn được `kb_documents.audience = 'TENANT'` — đảm bảo bằng RLS, không chỉ bằng prompt.
