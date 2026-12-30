-- Only explicitly marked equal-value sets receive proportional completion quotes.
create function network_economy.remaining_set_price(actor uuid, product uuid, full_price bigint)
returns bigint language sql stable set search_path='' as $$
 select nullif(ceil(full_price::numeric * count(*) filter(where owned.product_id is null)
                   / nullif(count(*),0)),0)::bigint
 from network_economy.bundle_members m
 left join public.player_inventory owned on owned.user_id=actor and owned.product_id=m.member and owned.quantity>0
 where m.bundle=product
$$;
revoke all on function network_economy.remaining_set_price(uuid,uuid,bigint) from public,anon,authenticated;

create or replace function network_economy.catalog(p_user uuid,p_owned boolean) returns jsonb
language sql stable set search_path='' as $$
 select coalesce(jsonb_agg(to_jsonb(row) order by row.featured desc,row.created_at desc,row.name),'[]')
 from (
   select p.id,p.name,p.description,p.created_at,i.category,i.acquisition,i.featured,i.asset,i.preview,i.placeholder,
    i.collection_id,c.name as collection_name,r.id as rarity,r.name as rarity_name,r.color,
    case when p.item_metadata->>'completion_price'='proportional'
         then network_economy.remaining_set_price(p_user,p.id,coalesce(i.price_override,d.price))
         else coalesce(i.price_override,d.price) end as price,l.layout_key,a.manifest,
    v.acquired_at, coalesce(v.item_metadata->>'network_source','legacy') as source,
    array(select destination from network_economy.compatibility where product_id=p.id order by destination) as games,
    array(select context from network_economy.equipped where user_id=p_user and product_id=p.id order by context) as equipped,
    i.prerequisite is null or exists(select from public.player_inventory q where q.user_id=p_user and q.product_id=i.prerequisite) as eligible
   from public.shop_products p join network_economy.items i on i.product_id=p.id
   join network_economy.rarities r on r.id=i.rarity
   left join network_economy.collections c on c.id=i.collection_id
   left join network_economy.prices d on d.category=i.category and d.rarity=i.rarity
   left join network_economy.profile_layouts l on l.product_id=i.product_id
   left join network_economy.profile_assets a on a.product_id=i.product_id
   left join public.player_inventory v on v.user_id=p_user and v.product_id=p.id
   where (p_owned and v.product_id is not null) or (
     not p_owned and i.published and i.acquisition='market' and not i.placeholder
     and (i.category<>'profile-layout' or l.product_id is not null)
     and coalesce(i.available_from,'-infinity')<=now() and coalesce(i.available_until,'infinity')>now()
   )
 ) row
$$;

create or replace function public.network_purchase_v1(p_product uuid,p_request uuid,p_quote bigint)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=network_economy.member(); product public.shop_products; item network_economy.items;
 previous public.shop_purchases; cost bigint; sale uuid; child uuid;
begin
 if p_request is null or p_quote is null then raise exception 'A purchase confirmation is required'; end if;
 perform network_economy.lock_member(actor);
 select * into previous from public.shop_purchases where user_id=actor and request_id=p_request;
 if found then
   if previous.product_id<>p_product or previous.unit_price<>p_quote then raise exception 'Purchase reference already used'; end if;
   return jsonb_build_object('id',previous.id,'price',previous.total_price);
 end if;
 perform network_economy.require_enabled();
 select * into strict product from public.shop_products where id=p_product for update;
 select * into strict item from network_economy.items where product_id=p_product for share;
 if not item.published or item.acquisition<>'market' or item.placeholder or
    coalesce(item.available_from,'-infinity')>now() or coalesce(item.available_until,'infinity')<=now()
    or (product.game_key='guest-list' and not exists(select 1 from public.guest_armory_catalog where product_id=p_product and slot<>'bundle')) then
   raise exception 'Item unavailable';
 end if;
 select coalesce(item.price_override,(select price from network_economy.prices where category=item.category and rarity=item.rarity)) into cost;
 if product.item_metadata->>'completion_price'='proportional' then
   cost:=network_economy.remaining_set_price(actor,p_product,cost);
 end if;
 if cost is null or cost<>p_quote then raise exception 'Price changed. Refresh and confirm the new price.'; end if;
 if product.stock_remaining=0 then raise exception 'Item out of stock'; end if;
 if exists(select from public.player_inventory where user_id=actor and product_id=p_product) then raise exception 'Item already owned'; end if;
 if item.prerequisite is not null and not exists(select from public.player_inventory where user_id=actor and product_id=item.prerequisite) then
   raise exception 'Ownership requirement has not been met';
 end if;
 insert into public.shop_purchases(user_id,game_key,product_id,currency_code,quantity,unit_price,total_price,request_id)
 values(actor,product.game_key,p_product,'COIN',1,cost,cost,p_request) returning id into sale;
 perform network_economy.coin(actor,-cost,'purchase',sale,'Marketplace purchase');
 perform network_economy.grant_item(actor,p_product,'purchase',sale);
 for child in select member from network_economy.bundle_members where bundle=p_product loop
   perform network_economy.grant_item(actor,child,'purchase',sale);
 end loop;
 if product.stock_remaining is not null then
   update public.shop_products set stock_remaining=stock_remaining-1 where id=p_product;
 end if;
 return jsonb_build_object('id',sale,'price',cost);
end $$;
