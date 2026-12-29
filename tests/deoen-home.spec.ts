import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { localSql, seedNetworkSession } from './helpers/networkSession';

test('uses the Network identity and moderation in the signed-in home', async ({ page, browser, baseURL }) => {
  const second = await browser.newPage({ baseURL, viewport: { width: 390, height: 844 } });
  try {
    const writer = await seedNetworkSession(page, 'DeØen writer');
    const reader = await seedNetworkSession(second, 'DeØen reader');
    const clip = randomUUID();
    localSql(`insert into network_feed.entries(id,author_id,audience,body,clip_path,created_at)
      values ('${clip}','${reader}','network','Test hand','${reader}/${clip}.webm', now() - interval '2 days');
      insert into network_feed.highlight_sources(entry_id,game_slug,free_play_table_code)
      values ('${clip}','poker','QADE01');`);

    const home = '/home?highlight=' + clip;
    const loungeText = 'Lounge post ' + clip;
    const replyText = 'Clip reply ' + clip;
    await page.goto(home);
    await expect(page.getByRole('heading', { name: 'network_' + writer.slice(0, 8) })).toBeVisible();
    const customize = page.getByRole('button', { name: 'Customize DeØen' });
    await expect(customize).toBeEnabled();
    await customize.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('button', { name: 'Flash' })).toBeFocused();
    await page.getByRole('button', { name: 'Silver' }).click();
    await page.getByLabel('Short status').fill('Here with zero matches.');
    await page.getByRole('button', { name: 'Save look' }).click();
    await expect(customize).toBeFocused();

    await page.getByRole('button', { name: 'Shit talk' }).click();
    await expect(page.getByRole('button', { name: 'The lounge' })).toBeFocused();
    await page.getByRole('textbox', { name: 'Your lounge post' }).fill(loungeText);
    await page.getByRole('button', { name: '0 replies' }).click();
    await page.getByRole('textbox', { name: 'Your clip reply' }).fill(replyText);
    await page.getByRole('button', { name: 'Post reply', exact: true }).click();
    await expect(page.getByText(replyText, { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'The lounge' }).click();
    await expect(page.getByRole('textbox', { name: 'Your lounge post' })).toHaveValue(loungeText);
    await page.getByRole('button', { name: 'Post to lounge' }).click();
    await expect(page.getByRole('list', { name: 'Lounge posts' }).getByText(loungeText, { exact: true })).toBeVisible();
    await page.reload();
    await expect(page.getByText('Here with zero matches.')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Join table in a new tab' }))
      .toHaveAttribute('href', 'https://foldedpoker.com/#/table/QADE01');

    await second.goto(home);
    const reply = second.getByRole('listitem').filter({ hasText: replyText });
    await expect(reply.getByText('@network_' + writer.slice(0, 8))).toBeVisible();
    await expect(reply.locator('img')).toHaveAttribute('data-finish', 'silver');

    await reply.getByLabel('Options for @network_' + writer.slice(0, 8)).click();
    await reply.getByRole('button', { name: 'Report', exact: true }).click();
    await reply.getByRole('button', { name: 'Send report' }).click();
    await expect(reply.getByText('Report sent to moderators.')).toBeVisible();
    await reply.getByLabel('Options for @network_' + writer.slice(0, 8)).click();
    second.once('dialog', dialog => dialog.accept());
    await reply.getByRole('button', { name: 'Block player' }).click();
    await expect(reply).toHaveCount(0);
  } finally {
    await second.close();
  }
});
