import { expect, test } from '@playwright/test';
import { ACCOUNTS, login } from './helpers';

test('Login -> Create Group -> Join Group -> Create Post', async ({ browser }) => {
  const name = `Nhóm E2E ${Date.now()}`;
  const owner = await (await browser.newContext()).newPage();
  await login(owner, ACCOUNTS.manager);
  await owner.goto('/groups');
  await owner.getByRole('button', { name: 'Tạo nhóm' }).click();
  await owner.getByLabel('Tên nhóm').fill(name);
  await owner.getByRole('button', { name: 'Tạo nhóm' }).last().click();
  await expect(owner.getByRole('heading', { name })).toBeVisible();
  const groupUrl = owner.url();

  const member = await (await browser.newContext()).newPage();
  await login(member, ACCOUNTS.employee);
  await member.goto(groupUrl);
  await member.getByRole('button', { name: 'Tham gia' }).click();
  await expect(member.getByRole('button', { name: 'Rời nhóm' })).toBeVisible();

  const text = `Bài trong nhóm ${Date.now()}`;
  await member.getByRole('button', { name: 'Tạo bài viết' }).first().click();
  await member.getByRole('textbox', { name: /Bạn đang nghĩ gì/ }).fill(text);
  await member.getByRole('button', { name: 'Đăng', exact: true }).click();
  await expect(member.getByRole('article').filter({ hasText: text })).toBeVisible();
});
