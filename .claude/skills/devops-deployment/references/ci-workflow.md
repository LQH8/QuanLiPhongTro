# CI/CD Workflows — SmartHost AI

Phiên bản action (`@v4`, `@v1`…) và lệnh CLI: xác minh với tài liệu chính thức/README tại thời điểm triển khai.
Điều chỉnh tên script theo `package.json` thật.

## `.github/workflows/ci.yml` — chạy mỗi PR và push `main`
```yaml
name: CI
on:
  pull_request:
  push:
    branches: [main]

concurrency:
  group: ci-${{ github.ref }}
  cancel-in-progress: true

jobs:
  app:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
          cache: npm
      - run: npm ci
      - run: npm run lint
      - run: npm run typecheck          # tsc --noEmit
      - run: npm test -- --run      # vitest
      - run: npm audit --prod --audit-level high
      - run: npm run build
        env:                          # giá trị giả để build qua bước validate env
          NEXT_PUBLIC_APP_URL: http://localhost:3000
          NEXT_PUBLIC_SUPABASE_URL: http://127.0.0.1:54321
          NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: ci-placeholder-key-000000

  database:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: supabase/setup-cli@v1
        with:
          version: latest             # nên ghim phiên bản cụ thể
      - run: supabase start
      - run: supabase db lint
      - run: supabase test db
      - name: Types up to date
        run: |
          supabase gen types typescript --local > /tmp/database.types.ts
          diff -u packages/types/src/database.ts /tmp/database.types.ts
```
Tùy chọn job `e2e` (Playwright) chạy trên `main` hoặc nightly: `supabase start` → `npm run build && npm start &` →
`npx playwright test`.

## `.github/workflows/db-deploy.yml` — đẩy migration có phê duyệt
```yaml
name: DB Deploy
on:
  workflow_dispatch:
    inputs:
      target:
        description: staging | production
        required: true
        type: choice
        options: [staging, production]

jobs:
  push-migrations:
    runs-on: ubuntu-latest
    environment: ${{ inputs.target }}   # Environment "production" cấu hình Required reviewers
    steps:
      - uses: actions/checkout@v4
      - uses: supabase/setup-cli@v1
      - run: supabase link --project-ref "$SUPABASE_PROJECT_REF"
        env:
          SUPABASE_ACCESS_TOKEN: ${{ secrets.SUPABASE_ACCESS_TOKEN }}
          SUPABASE_DB_PASSWORD: ${{ secrets.SUPABASE_DB_PASSWORD }}
          SUPABASE_PROJECT_REF: ${{ vars.SUPABASE_PROJECT_REF }}
      - run: supabase migration list
        env:
          SUPABASE_ACCESS_TOKEN: ${{ secrets.SUPABASE_ACCESS_TOKEN }}
          SUPABASE_DB_PASSWORD: ${{ secrets.SUPABASE_DB_PASSWORD }}
      - run: supabase db push
        env:
          SUPABASE_ACCESS_TOKEN: ${{ secrets.SUPABASE_ACCESS_TOKEN }}
          SUPABASE_DB_PASSWORD: ${{ secrets.SUPABASE_DB_PASSWORD }}
```
- Có thể dùng `supabase db push --dry-run` trước để xem migration sẽ áp dụng (xác minh cờ với phiên bản CLI).
- Claude không tự kích hoạt workflow production; chỉ chuẩn bị và yêu cầu người dùng chạy/phê duyệt.

## Branch protection (GitHub)
- `main`: yêu cầu PR, CI `app` + `database` xanh, ≥ 1 review (nếu làm nhóm), không force push.
