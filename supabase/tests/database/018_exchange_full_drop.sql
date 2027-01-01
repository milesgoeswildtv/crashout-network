begin;
create extension if not exists pgtap with schema extensions;
set local search_path=public,extensions,pg_temp;
select plan(4);
select is(count(*)::int,145,'The full drop contains 145 individually published DeØen models')
  from network_economy.degen_parts d join network_economy.items i using(product_id)
  where d.id like 'drop-%' and i.published and i.acquisition='market' and not i.placeholder;
select is(count(*)::int,5,'All five body regions have ten priced accessories')
  from (select d.definition->>'slot' from network_economy.degen_parts d join network_economy.items i using(product_id)
        where d.id like 'drop-%' and d.definition->>'kind'='accessory' and i.published and i.price_override in (300,780,2700)
        group by 1 having count(*)=10) slots;
select is(count(*)::int,19,'Every purchasable coordinated set grants its five different body slots')
  from (select b.id from public.shop_products b join network_economy.bundle_members m on m.bundle=b.id
        join network_economy.degen_parts d on d.product_id=m.member join network_economy.items i on i.product_id=b.id
        where d.id like 'drop-%' and i.published and i.collection_id='degen-'||(d.definition->>'collection')
        group by b.id having count(*)=5 and count(distinct d.definition->>'slot')=5) offers;
select is(count(*)::int,50,'Each universal drop accessory fits all 25 matching hosts, including the three Starter Originals')
  from (select a.id
        from network_economy.degen_parts a join network_economy.degen_parts h on h.definition->>'slot'=a.definition->>'slot'
        cross join lateral jsonb_array_elements(h.definition->'sockets') socket
        where a.id like 'drop-%' and a.definition->>'kind'='accessory' and h.definition->>'kind'='primary'
          and a.definition->>'fit'='universal' and socket->>'id'=a.definition->>'socket'
        group by a.id having count(distinct h.id)=25
          and count(distinct h.id) filter (where h.definition->>'unlock'='starter-original')=3) fitted;
select * from finish();
rollback;
