import { randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { localSql, seedNetworkSession } from './helpers/networkSession';

async function credentials(page: Page) {
  return page.evaluate(() => JSON.parse(localStorage.getItem('sb-127-auth-token')!).access_token as string);
}
function rpc(token: string, name: string, data: Record<string, unknown> = {}) {
  return fetch(process.env.VITE_SUPABASE_URL + '/rest/v1/rpc/' + name, {
    method: 'POST',
    headers: { apikey: process.env.VITE_SUPABASE_ANON_KEY!, Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
}

test('the resident keeps its identity and settles one trip across browser sessions', async ({ page, browser, baseURL }) => {
  test.setTimeout(110_000);
  const owner = await seedNetworkSession(page, 'Companion owner');
  const economyEnabled = localSql('select enabled from network_economy.settings').toString().includes('\n t\n');
  localSql(`update network_economy.settings set enabled=true;
    select network_economy.grant_item('${owner}',product_id,'test',null)
      from network_economy.degen_parts where definition->>'collection'='no-change';
    insert into network_economy.degen_loadouts(user_id,slot,name,items,active)
      select '${owner}',1,'Day One',jsonb_object_agg(definition->>'slot',id),true
      from network_economy.degen_parts where definition->>'kind'='primary' and definition->>'collection'='no-change';`);
  const sender = await browser.newPage({ baseURL, reducedMotion: 'reduce' });
  let device: Page | undefined;
  try {
    const friend = await seedNetworkSession(sender, 'Companion friend');
    localSql(`insert into public.friendships(requester,addressee,status) values('${friend}','${owner}','accepted')`);

    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/home');
    const trigger = page.getByRole('button', { name: 'Interact with your DeØen' });
    await expect(trigger).toBeVisible({ timeout: 15000 });
    const initial = await trigger.elementHandle();
    await trigger.focus();
    await page.keyboard.press('Enter');
    const menu = page.getByRole('group', { name: 'DeØen interactions' });
    await expect(menu.getByRole('button')).toHaveCount(4);
    await expect(menu.getByRole('button', { name: 'WORKSHOP' })).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await expect(menu.getByRole('button', { name: 'BAD DECISIØNS' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(menu).toHaveCount(0);
    await expect(trigger).toBeFocused();
    await trigger.click();
    await menu.getByRole('button', { name: 'WORKSHOP' }).click();
    await expect(page).toHaveURL(/\/degen$/);
    expect(await trigger.evaluate((element, previous) => element === previous, initial)).toBe(true);
    await page.goBack();
    await expect(page).toHaveURL(/\/home$/);

    device = await browser.newPage({ baseURL, reducedMotion: 'reduce',
      viewport: { width: 320, height: 640 }, hasTouch: true, isMobile: true });
    await seedNetworkSession(device, 'Companion owner', owner);
    await device.goto('/home');
    const touch = device.getByRole('button', { name: 'Interact with your DeØen' });
    await touch.tap();
    const mobileMenu = device.getByRole('group', { name: 'DeØen interactions' });
    for (const button of await mobileMenu.getByRole('button').all()) {
      const bounds = (await button.boundingBox())!;
      expect(bounds.x).toBeGreaterThanOrEqual(0);
      expect(bounds.y).toBeGreaterThanOrEqual(0);
      expect(bounds.x + bounds.width).toBeLessThanOrEqual(320);
      expect(bounds.y + bounds.height).toBeLessThanOrEqual(640);
    }
    await device.touchscreen.tap(4, 4);
    await expect(mobileMenu).toHaveCount(0);
    const token = await credentials(device);
    await touch.tap();
    await mobileMenu.getByRole('button', { name: 'IDLE TOGGLE' }).tap();
    await expect.poll(async () => (await (await rpc(token, 'deoen_state_v1')).json()).roaming).toBe(false);
    await device.reload();
    await touch.tap();
    await expect(mobileMenu.getByRole('button', { name: 'IDLE TOGGLE' })).toHaveAttribute('aria-pressed', 'true');
    await mobileMenu.getByRole('button', { name: 'BAD DECISIØNS' }).tap();
    const adventure = device.getByRole('dialog', { name: 'BAD DECISIØNS' });
    await expect(adventure).toBeVisible();
    await expect(adventure.getByRole('button', { name: 'Send DeØen' })).toHaveCount(3, { timeout: 15000 });
    await adventure.getByRole('button', { name: 'Send DeØen' }).first().tap();
    await expect(touch).toHaveCount(0);
    const { trip } = await (await rpc(token, 'deoen_state_v1')).json();
    expect(trip.phase).toBe('away');
    expect((await rpc(token, 'deoen_claim_v1', { p_adventure: trip.id })).ok).toBe(false);

    await sender.goto('/home');
    const friendToken = await credentials(sender);
    const ownerPlayerId = localSql(`select player_id from public.profiles where id='${owner}'`).toString().match(/\n ([A-Z0-9]{6})\n/)![1];
    const sent = await rpc(friendToken, 'deoen_send_v1', {
      p_player_id: ownerPlayerId, p_message: 'Keep the clipboard.', p_request: randomUUID(),
    });
    expect(sent.ok).toBe(true);
    await page.reload();
    await expect(trigger).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Unread D2D delivery' })).toHaveCount(0);
    const desktopToken = await credentials(page);
    expect(desktopToken).not.toEqual(token);
    const fromDesktop = await (await rpc(desktopToken, 'deoen_state_v1')).json();
    expect(fromDesktop.trip).toEqual(trip);
    expect(fromDesktop.unread).toBe(true);

    // Only the local test database moves time and sets a predictable CØIN roll.
    localSql(`update network_economy.settings set enabled=true;
      update deoen_life.adventures set started_at=now()-interval '1 hour',ready_at=now()-interval '1 minute',
        configuration=configuration||'{"coin_min":26,"coin_max":26,"coin_units":1000000000}'::jsonb
      where user_id='${owner}' and claimed_at is null;`);
    await page.reload();
    await expect(page.getByRole('button', { name: 'Your DeØen is back' })).toBeVisible();
    await trigger.click();
    await expect(page.getByRole('button', { name: 'Welcome back & collect' })).toBeVisible();

    const [first, duplicate] = await Promise.all([
      rpc(token, 'deoen_claim_v1', { p_adventure: trip.id }),
      rpc(desktopToken, 'deoen_claim_v1', { p_adventure: trip.id }),
    ]);
    expect(first.ok && duplicate.ok).toBe(true);
    const report = await first.json();
    expect(await duplicate.json()).toEqual(report);
    await page.getByRole('button', { name: 'Welcome back & collect' }).click();
    await expect(page.getByText(report.story[0], { exact: true })).toBeVisible();
    const settlement = localSql(`select jsonb_build_object(
      'entries',(select count(*) from public.wallet_ledger where reference_id='${trip.id}' and source='deoen-adventure'),
      'xp',(select lifetime_xp from deoen_life.companions where user_id='${owner}'),
      'coin',(select delta from public.wallet_ledger where reference_id='${trip.id}' and source='deoen-adventure'),
      'reconciled',(select w.balance=coalesce(sum(l.delta),0) from public.game_wallets w
        left join public.wallet_ledger l on l.wallet_id=w.id where w.user_id='${owner}' and w.game_key is null group by w.id));`).toString();
    expect(JSON.parse(settlement.match(/\{[^\n]+\}/)![0])).toEqual({ entries: 1, xp: report.xp, coin: 26, reconciled: true });

    await page.reload();
    await trigger.click();
    await menu.getByRole('button', { name: 'BAD DECISIØNS' }).click();
    const journal = page.getByRole('dialog', { name: 'BAD DECISIØNS' });
    await journal.getByRole('button', { name: 'Journal', exact: true }).click();
    await journal.getByText(report.title, { exact: false }).first().click();
    await expect(journal.getByText(report.story[0], { exact: true })).toBeVisible();
    await journal.getByRole('button', { name: 'Share to AfterhØurs' }).click();
    await expect(journal.getByLabel('AfterhØurs audience')).toHaveValue('friends');
    await journal.getByRole('button', { name: 'Confirm share' }).click();
    await expect(journal.getByRole('link', { name: 'View in AfterhØurs' })).toBeVisible();
    await journal.getByRole('button', { name: 'Close DeØen panel' }).click();
    await page.getByRole('button', { name: 'Unread D2D delivery' }).click();
    const inbox = page.getByRole('dialog', { name: 'D2D' });
    await inbox.getByRole('button', { name: /Companion friend/ }).click();
    await expect(inbox.getByText('Keep the clipboard.')).toBeVisible();
    await inbox.getByRole('button', { name: 'Reply', exact: true }).click();
    await inbox.getByLabel('Message').fill('Only if it’s laminated.');
    await inbox.getByRole('button', { name: 'Send message' }).click();
    await expect(inbox.getByText('Message delivered.')).toBeVisible();
  } finally {
    await sender.close();
    await device?.close();
    localSql(`update network_economy.settings set enabled=${economyEnabled};`);
  }
});
