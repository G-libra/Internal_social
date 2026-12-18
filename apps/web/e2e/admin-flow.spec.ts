import { expect, test } from '@playwright/test';
import { ACCOUNTS, login } from './helpers';

test('Admin -> Create User -> Assign Role -> Disable User', async ({ page }) => {
  const tag = Date.now().toString(36);
  await login(page, ACCOUNTS.admin);
  await page.goto('/admin/users');
  await page.getByRole('button', { name: 'Thêm người dùng' }).click();
  await page.getByLabel('Mã nhân viên').fill(`E2E-${tag}`);
  await page.getByLabel('Họ tên').fill(`Nhân viên ${tag}`);
  await page.getByLabel('Email', { exact: true }).fill(`e2e-${tag}@company.local`);
  await page.getByRole('button', { name: 'Tạo', exact: true }).click();
  await page.getByLabel('Tìm người dùng').fill(`e2e-${tag}`);
  const row = page.getByRole('row').filter({ hasText: `e2e-${tag}@company.local` });
  await expect(row).toBeVisible();
  await row.getByRole('button', { name: 'Vai trò' }).click();
  await page.getByLabel('MODERATOR').check();
  await page.getByRole('button', { name: 'Lưu', exact: true }).click();
  await expect(row.getByText('MODERATOR')).toBeVisible();
  page.once('dialog', (d) => void d.accept());
  await row.getByRole('button', { name: 'Khóa', exact: true }).click();
  await expect(row.getByText('LOCKED')).toBeVisible();
});

test('employees cannot reach the admin area', async ({ page }) => {
  await login(page, ACCOUNTS.employee);
  await page.goto('/admin');
  await expect(page.getByText(/403/)).toBeVisible();
});

test('@responsive mobile shows bottom navigation and a floating create button', async ({ page }) => {
  await login(page, ACCOUNTS.employee);
  await expect(page.getByRole('navigation', { name: 'Điều hướng nhanh' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Tạo bài viết' }).first()).toBeVisible();
});

test('dark mode toggle persists', async ({ page }) => {
  await login(page, ACCOUNTS.employee);
  await page.getByRole('button', { name: 'Chế độ tối' }).click();
  await expect(page.locator('html')).toHaveClass(/dark/);
  await page.reload();
  await expect(page.locator('html')).toHaveClass(/dark/);
});
