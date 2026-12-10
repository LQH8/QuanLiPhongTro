# Tooling Setup — Vitest, Testing Library, Playwright

Tất cả API dưới đây phụ thuộc phiên bản — kiểm tra `package.json` và tài liệu chính thức trước khi áp dụng.

## Cài đặt (ví dụ npm)
```bash
npm install -D vitest @vitejs/plugin-react vite-tsconfig-paths jsdom \
  @testing-library/react @testing-library/dom @testing-library/user-event @testing-library/jest-dom \
  @playwright/test @axe-core/playwright
npx playwright install --with-deps chromium
```

## vitest.config.ts
```ts
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tsconfigPaths from 'vite-tsconfig-paths';

export default defineConfig({
  plugins: [tsconfigPaths(), react()],
  test: {
    // Tách unit/component (jsdom) và integration (node + Supabase local).
    // Cú pháp `projects` thay đổi giữa các bản Vitest (trước đây là "workspace") — xác minh với tài liệu chính thức.
    projects: [
      {
        extends: true,
        test: {
          name: 'unit',
          environment: 'jsdom',
          include: ['src/**/*.test.{ts,tsx}'],
          exclude: ['src/**/*.int.test.ts'],
          setupFiles: ['./tests/setup.ts'],
        },
      },
      {
        extends: true,
        test: {
          name: 'integration',
          environment: 'node',
          include: ['src/**/*.int.test.ts'],
          testTimeout: 20_000,
        },
      },
    ],
  },
});
```

## tests/setup.ts
```ts
import '@testing-library/jest-dom/vitest';
import { afterEach } from 'vitest';
import { cleanup } from '@testing-library/react';

afterEach(() => cleanup());
```

## Component test mẫu
```tsx
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi } from 'vitest';
import { RecordPaymentForm } from './record-payment-form';

describe('RecordPaymentForm', () => {
  it('báo lỗi khi số tiền <= 0', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    render(<RecordPaymentForm invoiceId="inv-1" onSubmit={onSubmit} />);
    await user.type(screen.getByLabelText('Số tiền'), '0');
    await user.click(screen.getByRole('button', { name: 'Ghi nhận' }));
    expect(await screen.findByText(/lớn hơn 0/)).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });
});
```
Component gọi Server Action: truyền action qua prop hoặc `vi.mock('../actions', ...)` để test UI độc lập;
logic của action được test ở tầng integration.

## Integration test với Supabase local
```ts
// tests/helpers/supabase.ts
import { createClient } from '@supabase/supabase-js';
import type { Database } from '@/types/database.types';

const url = process.env.SUPABASE_URL!;           // từ `supabase status`
const anonKey = process.env.SUPABASE_ANON_KEY!;  // publishable/anon key local
const secretKey = process.env.SUPABASE_SECRET_KEY!; // service-role/secret key local — CHỈ dùng để seed

export const admin = createClient<Database>(url, secretKey, { auth: { persistSession: false } });

export async function createUserClient(email: string, password = 'Test#12345') {
  await admin.auth.admin.createUser({ email, password, email_confirm: true });
  const client = createClient<Database>(url, anonKey, { auth: { persistSession: false } });
  const { error } = await client.auth.signInWithPassword({ email, password });
  if (error) throw error;
  return client;
}
```
Lấy biến môi trường local: chạy `supabase status` (có tùy chọn xuất dạng env — xác minh `supabase status --help`).
Không bao giờ trỏ các biến này tới project remote.

## Fake time
```ts
beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date('2026-12-31T16:30:00Z')); }); // 23:30 giờ VN 31/12
afterEach(() => vi.useRealTimers());
```

## Mock dịch vụ ngoài
- Ưu tiên dependency injection: service nhận `aiClient`/`ocrEngine` qua tham số → test truyền fake.
- MSW (tùy chọn) cho code gọi `fetch` trực tiếp: `setupServer(http.post(url, () => HttpResponse.json(...)))`
  từ `msw/node` (API MSW v2 — xác minh phiên bản).

## playwright.config.ts
```ts
import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  retries: process.env.CI ? 2 : 0,
  use: { baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:3000', trace: 'on-first-retry', locale: 'vi-VN', timezoneId: 'Asia/Ho_Chi_Minh' },
  projects: [
    { name: 'setup', testMatch: /.*\.setup\.ts/ },
    { name: 'chromium', use: { ...devices['Desktop Chrome'], storageState: 'tests/e2e/.auth/owner.json' }, dependencies: ['setup'] },
    { name: 'mobile', use: { ...devices['Pixel 7'], storageState: 'tests/e2e/.auth/owner.json' }, dependencies: ['setup'] },
  ],
  webServer: { command: 'npm run build && npm start', url: 'http://localhost:3000', reuseExistingServer: !process.env.CI },
});
```

## Auth setup + axe
```ts
// tests/e2e/auth.setup.ts
import { test as setup, expect } from '@playwright/test';
setup('đăng nhập owner', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('Email').fill(process.env.E2E_OWNER_EMAIL!);
  await page.getByLabel('Mật khẩu').fill(process.env.E2E_OWNER_PASSWORD!);
  await page.getByRole('button', { name: 'Đăng nhập' }).click();
  await expect(page).toHaveURL(/\/dashboard|\/[a-z0-9-]+\//);
  await page.context().storageState({ path: 'tests/e2e/.auth/owner.json' });
});

// tests/e2e/invoices.spec.ts
import AxeBuilder from '@axe-core/playwright';
test('trang hóa đơn không có lỗi a11y', async ({ page }) => {
  await page.goto('/demo-chủ nhà/invoices');
  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(results.violations).toEqual([]);
});
```
