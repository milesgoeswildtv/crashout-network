import { expect, test } from '@playwright/test';
import { localSql, seedNetworkSession } from './helpers/networkSession';

test('players publish, reply, react and report while moderators can remove content', async ({ page, browser }, testInfo) => {
  test.setTimeout(60_000);
  const visitor = await browser.newPage();
  const moderator = await browser.newPage();
  const authorId = await seedNetworkSession(page, 'Feed Author');
  const visitorId = await seedNetworkSession(visitor, 'Feed Visitor');
  const moderatorId = await seedNetworkSession(moderator, 'Feed Moderator');
  localSql(`update public.user_roles set role='moderator' where user_id='${moderatorId}'`);

  const post = `Arcade update ${authorId.slice(0, 8)}`;
  const privatePost = `Friends update ${authorId.slice(0, 8)}`;
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/#feed');
  await expect(page.getByRole('heading', { name: 'AFTERHØURS' })).toBeVisible();
  await page.getByLabel('Write a post').fill(post);
  await page.getByRole('button', { name: 'Publish' }).click();
  const publicCard = page.getByRole('main').locator('article').filter({ hasText: post });
  await expect(publicCard).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('feed-mobile.png'), fullPage: true });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.screenshot({ path: testInfo.outputPath('feed-desktop.png'), fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  const publicLink = await publicCard.getByRole('link', { name: '0 replies' }).getAttribute('href');
  expect(publicLink).toMatch(/^\/afterhours\/post\//);

  await page.getByLabel('Write a post').fill(privatePost);
  await page.getByRole('combobox', { name: 'Audience' }).selectOption('friends');
  await page.getByRole('button', { name: 'Publish' }).click();
  await expect(page.getByRole('button', { name: 'Friends', exact: true })).toHaveAttribute('aria-pressed', 'true');
  const privateCard = page.getByRole('main').locator('article').filter({ hasText: privatePost });
  await expect(privateCard).toBeVisible();
  const privateLink = await privateCard.getByRole('link', { name: '0 replies' }).getAttribute('href');
  expect(privateLink).toMatch(/^\/afterhours\/post\//);
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

  await visitor.goto(privateLink!);
  await expect(visitor.getByRole('alert')).toHaveText('This post is unavailable');
  localSql(`insert into public.friendships(requester,addressee,status) values ('${authorId}','${visitorId}','accepted')`);
  await visitor.getByRole('button', { name: 'Try again' }).click();
  await expect(visitor.getByRole('main').getByText(privatePost)).toBeVisible();
  await visitor.getByLabel('Write a reply').fill('Reply visible to friends');
  await visitor.getByRole('button', { name: 'Reply', exact: true }).click();
  await expect(visitor.getByText('Reply visible to friends')).toBeVisible();

  await visitor.goto(publicLink!);
  await visitor.getByRole('button', { name: 'React', exact: true }).click();
  await expect(visitor.getByRole('main').getByRole('button', { name: 'Remove reaction' })).toHaveAttribute('aria-pressed', 'true');
  await visitor.getByRole('button', { name: 'Report', exact: true }).click();
  await visitor.getByLabel('Details (optional)').fill('Browser moderation test');
  await visitor.getByRole('button', { name: 'Send report', exact: true }).click();
  await expect(visitor.getByText('Report sent to moderators.')).toBeVisible();

  await page.goto('/#notifications');
  await expect(page.getByText('Someone replied to your post in the Network feed.')).toBeVisible();
  await expect(page.getByText('Reply visible to friends')).toHaveCount(0);

  await moderator.goto('/#admin');
  const report = moderator.locator('article').filter({ hasText: 'Browser moderation test' });
  await expect(report).toBeVisible();
  moderator.once('dialog', dialog => dialog.accept());
  await report.getByRole('button', { name: 'Remove content' }).click();
  await expect(moderator.getByText('Content removed.')).toBeVisible();
  await visitor.reload();
  await expect(visitor.getByRole('alert')).toHaveText('This post is unavailable');
  await moderator.close();
  await visitor.close();
});
