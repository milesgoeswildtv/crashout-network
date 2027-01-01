import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { localSql, seedNetworkSession } from './helpers/networkSession';

test('takes the Workshop identity from Home into AFTERHØURS and the original clip thread', async ({ page, browser, baseURL }) => {
  test.setTimeout(60_000);
  const second = await browser.newPage({ baseURL, viewport: { width: 390, height: 844 } });
  try {
    const writer = await seedNetworkSession(page, 'DeØen writer');
    const reader = await seedNetworkSession(second, 'DeØen reader');
    const clip = randomUUID();
    localSql(`insert into network_feed.entries(id,author_id,audience,body,clip_path,created_at)
      values ('${clip}','${reader}','network','Test hand','${reader}/${clip}.webm', now() - interval '2 days');
      insert into network_feed.highlight_sources(entry_id,game_slug,free_play_table_code)
      values ('${clip}','poker','QADE01');`);

    localSql(`update public.profiles set avatar_url='https://example.org/account-photo.jpg' where id='${writer}';
      select network_economy.grant_item('${writer}',product_id,'test',null) from network_economy.degen_parts
      where definition->>'collection'='no-change' or id='drop-head-snake-eyes';
      insert into network_economy.degen_loadouts(user_id,slot,name,items,active)
      select '${writer}',1,'Dice Mix',jsonb_object_agg(definition->>'slot',id),true from network_economy.degen_parts
      where definition->>'kind'='primary' and ((definition->>'collection'='no-change' and definition->>'slot'<>'head') or id='drop-head-snake-eyes');`);
    await page.goto('/home');
    await expect(page.getByRole('heading', { name: 'network_' + writer.slice(0, 8) })).toBeVisible();
    await page.getByRole('button', { name: 'Edit status' }).click();
    await page.getByLabel('Short status').fill('Here with zero matches.');
    await page.getByRole('button', { name: 'Save status' }).click();
    await expect(page.getByText('Here with zero matches.')).toBeVisible();
    await page.getByRole('link', { name: 'Customize DeØen' }).click();
    await expect(page.locator('.degen-stage-id h2')).toHaveText('Snake Eyes', { timeout: 15000 });

    await page.goto('/home?highlight=' + clip);
    await expect(page).toHaveURL(new RegExp('/afterhours/post/' + clip + '$'));
    const replyText = 'Clip reply ' + clip;
    await page.getByLabel('Write a reply').fill(replyText);
    await page.getByRole('button', { name: 'Reply', exact: true }).click();
    await expect(page.getByText(replyText, { exact: true })).toBeVisible();
    await expect(page.getByRole('link', { name: /Join this clip’s table/ }))
      .toHaveAttribute('href', 'https://foldedpoker.com/#/table/QADE01');

    await second.goto('/afterhours/post/' + clip);
    const reply = second.locator('article.feed-reply').filter({ hasText: replyText });
    await expect(reply).toContainText('@network_' + writer.slice(0, 8));
    await expect(reply.locator('img')).toHaveAttribute('src', '/assets/degen/v5/drop-head-snake-eyes.webp');
    await reply.getByRole('button', { name: 'Report', exact: true }).click();
    await reply.getByRole('button', { name: 'Send report' }).click();
    await expect(reply.getByText('Report sent to moderators.')).toBeVisible();
    second.once('dialog', dialog => dialog.accept());
    await reply.getByRole('button', { name: 'Block player' }).click();
    await expect(reply).toHaveCount(0);
  } finally {
    await second.close();
  }
});
