import { expect, test } from '@playwright/test';
import { ACCOUNTS, login } from './helpers';

test('Login -> Create Post -> Like -> Comment -> Notification', async ({ browser }) => {
  const text = `E2E bài viết ${Date.now()} #CongNghe`;
  const a = await (await browser.newContext()).newPage();
  await login(a, ACCOUNTS.employee);
  await a.getByRole('button', { name: 'Tạo bài viết' }).first().click();
  await a.getByRole('textbox', { name: /Bạn đang nghĩ gì/ }).fill(text);
  await a.getByRole('button', { name: 'Đăng', exact: true }).click();
  const card = a.getByRole('article').filter({ hasText: text }).first();
  await expect(card).toBeVisible();

  const b = await (await browser.newContext()).newPage();
  await login(b, ACCOUNTS.manager);
  const theirCard = b.getByRole('article').filter({ hasText: text }).first();
  await expect(theirCard).toBeVisible();
  await theirCard.getByRole('button', { name: /Thích/ }).click();
  await expect(theirCard.getByText('1 lượt thích')).toBeVisible();
  await theirCard.getByRole('button', { name: /Bình luận/ }).click();
  await theirCard.getByRole('textbox', { name: 'Nội dung bình luận' }).fill('Hay quá!');
  await theirCard.getByRole('button', { name: 'Gửi' }).click();
  await expect(theirCard.getByText('Hay quá!')).toBeVisible();

  // realtime: the author sees a toast + unread badge without reloading
  await expect(a.getByText('Bạn có thông báo mới').first()).toBeVisible({ timeout: 15_000 });
  await a.goto('/notifications');
  await expect(a.getByText(/đã bình luận bài viết của bạn/)).toBeVisible();
  await expect(a.getByText(/đã bày tỏ cảm xúc về bài viết của bạn/)).toBeVisible();
});
