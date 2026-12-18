import { expect, type Page } from '@playwright/test';

/** Password of the seeded demo accounts = SEED_DEFAULT_PASSWORD used when seeding. */
export const PASSWORD = process.env.E2E_PASSWORD ?? '';
export const ACCOUNTS = { admin: 'admin@company.local', manager: 'manager@company.local', employee: 'employee@company.local' } as const;

export async function login(page: Page, email: string): Promise<void> {
  if (!PASSWORD) throw new Error('Set E2E_PASSWORD to the SEED_DEFAULT_PASSWORD used when seeding');
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Mật khẩu').fill(PASSWORD);
  await page.getByRole('button', { name: 'Đăng nhập' }).click();
  await expect(page.getByRole('button', { name: /Tạo bài viết/ }).first()).toBeVisible();
}
