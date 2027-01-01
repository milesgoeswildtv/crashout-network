begin;
create extension if not exists pgtap with schema extensions;
set local search_path=public,extensions,pg_temp;
select plan(4);
select is(count(*)::int,60,'Exactly sixty current pieces are published')
  from network_economy.degen_parts d join network_economy.items i using(product_id)
  where i.published and i.acquisition='market' and not i.placeholder and d.definition->>'assetVersion'='5';
select is(count(*)::int,12,'Each collection includes five differently assigned primary slots')
  from (select d.definition->>'collection' from network_economy.degen_parts d
        join network_economy.items i using(product_id)
        where i.published and d.definition->>'kind'='primary'
        group by 1 having count(*)=5 and count(distinct d.definition->>'slot')=5) slots;
select is(count(*)::int,12,'Every purchasable set grants five pieces at the correct tier price')
  from (select b.id from public.shop_products b join network_economy.bundle_members m on m.bundle=b.id
        join network_economy.degen_parts d on d.product_id=m.member
        join network_economy.items i on i.product_id=b.id
        where i.published and i.collection_id='degen-'||(d.definition->>'collection')
        group by b.id,i.price_override having count(*)=5 and count(distinct d.definition->>'slot')=5
          and bool_and(case d.definition->>'tier' when 'A' then i.price_override=5200 when 'Ð' then i.price_override=2000 end)) offers;
select is(count(*)::int,0,'No legacy cosmetic, accessory, or set remains registered')
  from network_economy.items where (category in ('degen-primary','degen-accessory')
    or (category='bundle' and collection_id like 'degen-%'))
    and (not published or asset not like '/assets/degen/v5/%');
select * from finish();
rollback;
