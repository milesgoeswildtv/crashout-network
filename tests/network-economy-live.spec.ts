import { expect, test } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { localSql, seedNetworkSession } from './helpers/networkSession';

test('serializes parallel claims and prevents double spending across products', async ({ page, request }) => {
  test.setTimeout(60_000);
  const user = await seedNetworkSession(page, 'Economy race QA');
  const mission = randomUUID();
  const assignment = randomUUID();
  const first = randomUUID();
  const second = randomUUID();
  const url = new URL(process.env.VITE_SUPABASE_URL!);
  const ref = user.slice(0, 8);
  const sku = ref.toUpperCase();
  const enabled = localSql("select enabled from network_economy.settings").toString().includes(' t');
  localSql(`
    update network_economy.settings set enabled=true;
    insert into network_economy.missions(id,code,name,description,category,event_code,target,difficulty,coin,xp)
    values('${mission}','qa-race-${ref}','Concurrency grant','QA','street','network.mission_completed',1,'major',500,750);
    insert into network_economy.assignments(id,user_id,mission,category,rotation,snapshot,count,completed_at)
    select '${assignment}','${user}',id,category,'-infinity',to_jsonb(m),1,now() from network_economy.missions m where id='${mission}';
    insert into public.shop_products(id,sku,name,currency_code,price,item_type,item_key)
    values('${first}','QA-${sku}-A','QA First','COIN',1,'cosmetic','qa-${ref}-a'),
      ('${second}','QA-${sku}-B','QA Second','COIN',1,'cosmetic','qa-${ref}-b');
    insert into network_economy.items(product_id,rarity,category,acquisition,asset,price_override,published)
    select id,'common','avatar','market','https://assets.example.test/qa.png',500,true
    from public.shop_products where id in ('${first}','${second}');`);
  try {
    await page.goto('/#missions');
    const token = await page.evaluate(host => JSON.parse(localStorage.getItem('sb-' + host + '-auth-token')!).access_token, url.hostname.split('.')[0]);
    const headers = { apikey: process.env.VITE_SUPABASE_ANON_KEY!, authorization: 'Bearer ' + token };
    const rpc = (name: string, data: object) => request.post(url.origin + '/rest/v1/rpc/' + name, { headers, data });
    const claims = await Promise.all(Array.from({ length: 6 }, () => rpc('network_claim_v1', { p_id: assignment })));
    for (const claim of claims) {
      expect(claim.ok(), await claim.text()).toBeTruthy();
      expect(await claim.json()).toMatchObject({ coin: 500, xp: 750 });
    }
    const purchases = await Promise.all([first, second].map(product => rpc('network_purchase_v1', {
      p_product: product, p_quote: 500, p_request: randomUUID(),
    })));
    expect(purchases.filter(result => result.ok())).toHaveLength(1);
    const rejected = purchases.find(result => !result.ok())!;
    expect(await rejected.json()).toMatchObject({ message: 'Insufficient CØIN' });
    const snapshot = await rpc('network_member_economy_v1', {});
    expect(await snapshot.json()).toMatchObject({ balance: 0, rep: { xp: 750 } });
    const forbidden = await rpc('network_receive_event_v1', {
      p_destination: 'killer-among-us', p_event: 'unauthorized', p_version: 1, p_code: 'killer-among-us.match_completed',
      p_match: 'unauthorized', p_identity: user, p_time: new Date().toISOString(), p_objective: null, p_metadata: {},
    });
    expect(forbidden.ok()).toBe(false);
  } finally {
    localSql(`update network_economy.items set published=false where product_id in ('${first}','${second}');
      update network_economy.settings set enabled=${enabled};`);
  }
});
