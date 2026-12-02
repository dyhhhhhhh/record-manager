-- Cancellation scope must be proven from the body, not inferred from the subject.
-- Existing applied cancellations are retained: automatically restoring historical
-- orders would undo intentional user cancellations without reliable evidence.
alter table public.mail_events add column cancellation_resolution jsonb;

create or replace function public.confirm_order_event(
  p_event_id uuid,
  p_external_order_id text,
  p_ordered_at timestamptz,
  p_currency text,
  p_items_subtotal numeric,
  p_shipping_total numeric,
  p_additional_fee_total numeric,
  p_shipping_method text,
  p_discount_total numeric,
  p_tax_total numeric,
  p_total numeric,
  p_items jsonb
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  owner_id uuid := auth.uid();
  event_row public.mail_events%rowtype;
  order_id uuid;
  item jsonb;
  initial_fulfillment public.fulfillment_status := 'ordered';
begin
  if owner_id is null or not public.is_app_owner() then raise exception 'not allowed'; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then raise exception 'items are required'; end if;
  if p_items_subtotal < 0 or p_shipping_total < 0 or p_additional_fee_total < 0
    or p_discount_total < 0 or p_tax_total < 0 or p_total < 0 then
    raise exception 'amounts must be non-negative';
  end if;
  if p_items_subtotal + p_shipping_total + p_additional_fee_total - p_discount_total <> p_total then
    raise exception 'order total does not reconcile';
  end if;
  if (
    select coalesce(sum((entry->>'unitPrice')::numeric * coalesce((entry->>'quantity')::integer, 1)), 0)
    from jsonb_array_elements(p_items) as items(entry)
  ) <> p_items_subtotal then
    raise exception 'item total does not reconcile';
  end if;

  select * into event_row
  from public.mail_events
  where id = p_event_id and user_id = owner_id and event_type = 'order_confirmation';
  if not found then raise exception 'order event not found'; end if;

  perform pg_advisory_xact_lock(
    hashtextextended(owner_id::text || ':' || event_row.merchant || ':' || coalesce(event_row.external_order_id, ''), 0)
  );

  select * into event_row from public.mail_events
  where id = p_event_id and user_id = owner_id and event_type = 'order_confirmation' for update;
  if not found then raise exception 'order event not found'; end if;

  if event_row.status = 'applied' and event_row.related_order_id is not null then
    return event_row.related_order_id;
  end if;
  if event_row.status <> 'pending' then raise exception 'pending order event not found'; end if;


  if exists (
    select 1 from public.mail_events cancellation
    where cancellation.user_id = owner_id
      and cancellation.merchant = event_row.merchant
      and cancellation.external_order_id = event_row.external_order_id
      and cancellation.event_type = 'cancellation'
      and cancellation.parsed_payload->>'cancellationScope' = 'full'
      and (
        cancellation.status = 'applied'
        or (cancellation.status = 'pending' and cancellation.authentication_verified)
      )
  ) then
    raise exception 'cancelled orders cannot be imported';
  end if;

  if event_row.merchant <> 'cdjapan' and exists (
    select 1 from public.mail_events shipment
    where shipment.user_id = owner_id
      and shipment.merchant = event_row.merchant
      and shipment.external_order_id = event_row.external_order_id
      and shipment.event_type = 'shipment'
      and (
        shipment.status = 'applied'
        or (shipment.status = 'pending' and shipment.authentication_verified)
      )
  ) then
    initial_fulfillment := 'shipped';
  end if;

  insert into public.orders(
    user_id, merchant, external_order_id, ordered_at, currency, items_subtotal,
    shipping_total, additional_fee_total, shipping_method, discount_total, tax_total,
    original_total, effective_total, fulfillment_status
  ) values (
    owner_id, event_row.merchant, trim(p_external_order_id), p_ordered_at, upper(p_currency), p_items_subtotal,
    p_shipping_total, p_additional_fee_total, nullif(trim(p_shipping_method), ''), p_discount_total, p_tax_total,
    p_total, p_total, initial_fulfillment
  ) returning id into order_id;

  for item in select * from jsonb_array_elements(p_items)
  loop
    insert into public.order_items(
      id, order_id, merchant_item_id, album_title, artist_name, unit_price, quantity,
      source_image_url, product_url
    ) values (
      (item->>'id')::uuid, order_id, nullif(trim(item->>'merchantItemId'), ''),
      trim(item->>'albumTitle'), trim(item->>'artistName'),
      (item->>'unitPrice')::numeric, coalesce((item->>'quantity')::integer, 1),
      nullif(item->>'imageUrl', ''), nullif(item->>'productUrl', '')
    );
  end loop;

  update public.mail_events
  set external_order_id = trim(p_external_order_id), status = 'applied',
      related_order_id = order_id, applied_at = now()
  where user_id = owner_id
    and merchant = event_row.merchant
    and external_order_id = event_row.external_order_id
    and status = 'pending'
    and (
      event_type = 'order_confirmation'
      or (event_type = 'shipment' and authentication_verified)
    );

  if event_row.merchant = 'cdjapan' then
    perform public.refresh_cdjapan_shipment_coverage(owner_id, trim(p_external_order_id));
  end if;

  return order_id;
end;
$$;

create or replace function public.apply_mail_event_status(p_user_id uuid, p_event_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  event_row public.mail_events%rowtype;
  order_id uuid;
begin
  if auth.role() is distinct from 'service_role'
    and (auth.uid() is distinct from p_user_id or not public.is_app_owner()) then
    raise exception 'not allowed';
  end if;

  select * into event_row from public.mail_events
  where id = p_event_id and user_id = p_user_id and event_type in ('shipment', 'cancellation');
  if not found then raise exception 'status event not found'; end if;

  perform pg_advisory_xact_lock(
    hashtextextended(p_user_id::text || ':' || event_row.merchant || ':' || coalesce(event_row.external_order_id, ''), 0)
  );

  select * into event_row from public.mail_events
  where id = p_event_id and user_id = p_user_id and event_type in ('shipment', 'cancellation')
  for update;
  if not found then raise exception 'status event not found'; end if;
  if event_row.status = 'applied' then return event_row.related_order_id; end if;
  if event_row.status <> 'pending' then raise exception 'pending status event not found'; end if;
  if not event_row.authentication_verified then raise exception 'unverified status event'; end if;

  select id into order_id from public.orders
  where user_id = p_user_id
    and merchant = event_row.merchant
    and external_order_id = event_row.external_order_id
  for update;
  if not found then return null; end if;

  if event_row.event_type = 'cancellation'
    and coalesce(event_row.parsed_payload->>'cancellationScope', 'unknown') <> 'full' then
    update public.mail_events set parse_errors = '["取消范围或最终金额待确认，未自动更改订单"]'::jsonb
    where id = event_row.id;
    return null;
  end if;

  if event_row.event_type = 'shipment' and event_row.merchant <> 'cdjapan' then
    update public.orders
    set fulfillment_status = case
      when fulfillment_status = 'ordered' and cancelled_at is null then 'shipped'
      else fulfillment_status
    end
    where id = order_id;
  elsif event_row.event_type = 'cancellation' then
    update public.orders set cancelled_at = coalesce(cancelled_at, event_row.received_at)
    where id = order_id;
  end if;

  update public.mail_events
  set status = 'applied', related_order_id = order_id, applied_at = now()
  where id = event_row.id;

  if event_row.event_type = 'shipment' and event_row.merchant = 'cdjapan' then
    perform public.refresh_cdjapan_shipment_coverage(p_user_id, event_row.external_order_id);
  end if;

  return order_id;
end;
$$;


create or replace function public.set_pending_order_cancellation(
  p_event_id uuid,
  p_merchant text,
  p_external_order_id text,
  p_cancelled boolean
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  owner_id uuid := auth.uid();
  event_row public.mail_events%rowtype;
begin
  if owner_id is null or not public.is_app_owner() then
    raise exception 'not allowed';
  end if;

  if p_cancelled is null then
    raise exception 'cancellation state is required';
  end if;

  select * into event_row
  from public.mail_events
  where id = p_event_id
    and user_id = owner_id
    and merchant = p_merchant
    and external_order_id = p_external_order_id
    and event_type = 'order_confirmation'
    and status = 'pending'
    and related_order_id is null
  for update;

  if not found then
    raise exception 'pending order event not found';
  end if;

  if not p_cancelled and exists (
    select 1
    from public.mail_events cancellation
    where cancellation.user_id = owner_id
      and cancellation.merchant = event_row.merchant
      and cancellation.external_order_id = event_row.external_order_id
      and cancellation.event_type = 'cancellation'
      and cancellation.parsed_payload->>'cancellationScope' = 'full'
      and (
        cancellation.status = 'applied'
        or (cancellation.status = 'pending' and cancellation.authentication_verified)
      )
  ) then
    raise exception 'mail cancellation cannot be restored';
  end if;

  update public.mail_events
  set manually_cancelled_at = case
    when p_cancelled then coalesce(manually_cancelled_at, now())
    else null
  end
  where id = event_row.id;
end;
$$;

-- One transaction owns the event, selected rows and final payable amount.
create or replace function public.resolve_cancellation_event(
  p_event_id uuid,
  p_order_id uuid,
  p_mode text,
  p_item_ids uuid[],
  p_effective_total numeric
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  owner_id uuid := auth.uid();
  event_row public.mail_events%rowtype;
  order_row public.orders%rowtype;
  selected_count integer;
begin
  if owner_id is null or not public.is_app_owner() then raise exception 'not allowed'; end if;
  if p_mode is null or p_mode not in ('full', 'items', 'ignore') then raise exception 'invalid cancellation mode'; end if;

  select * into event_row from public.mail_events
  where id = p_event_id and user_id = owner_id and event_type = 'cancellation';
  if not found then raise exception 'cancellation event not found'; end if;
  perform pg_advisory_xact_lock(
    hashtextextended(owner_id::text || ':' || event_row.merchant || ':' || coalesce(event_row.external_order_id, ''), 0)
  );
  select * into event_row from public.mail_events
  where id = p_event_id and user_id = owner_id and event_type = 'cancellation' for update;
  if event_row.status not in ('pending', 'failed') then raise exception 'cancellation already resolved'; end if;

  if p_mode = 'ignore' then
    update public.mail_events set status = 'ignored', cancellation_resolution = jsonb_build_object(
      'mode', 'ignore', 'reviewedAt', now(), 'reviewedBy', owner_id
    ) where id = p_event_id;
    return;
  end if;

  select * into order_row from public.orders
  where id = p_order_id and user_id = owner_id
    and merchant = event_row.merchant and external_order_id = event_row.external_order_id
  for update;
  if not found then raise exception 'event does not belong to this order'; end if;
  if order_row.cancelled_at is not null then raise exception 'order already cancelled'; end if;
  if p_effective_total is null or p_effective_total < 0 or p_effective_total > 999999999999.99
    or p_effective_total <> round(p_effective_total, 2) or p_effective_total = 'NaN'::numeric then
    raise exception 'valid final payable amount is required';
  end if;

  if p_mode = 'items' then
    selected_count := coalesce(cardinality(p_item_ids), 0);
    if selected_count = 0 or selected_count <> (select count(distinct id) from unnest(p_item_ids) as ids(id)) then
      raise exception 'select distinct order items';
    end if;
    perform 1 from public.order_items where order_id = p_order_id for update;
    if selected_count <> (select count(*) from public.order_items
      where order_id = p_order_id and id = any(p_item_ids) and cancelled_at is null) then
      raise exception 'selected items are stale or do not belong to this order';
    end if;
    if selected_count >= (select count(*) from public.order_items where order_id = p_order_id and cancelled_at is null) then
      raise exception 'all remaining items selected; use whole-order cancellation';
    end if;
    update public.order_items set cancelled_at = now() where order_id = p_order_id and id = any(p_item_ids);
  else
    update public.orders set cancelled_at = now() where id = p_order_id;
  end if;
  update public.orders set effective_total = p_effective_total where id = p_order_id;
  update public.mail_events set status = 'applied', related_order_id = p_order_id, applied_at = now(),
    cancellation_resolution = jsonb_build_object(
      'mode', p_mode, 'itemIds', coalesce(to_jsonb(p_item_ids), '[]'::jsonb),
      'effectiveTotal', p_effective_total, 'reviewedAt', now(), 'reviewedBy', owner_id
    )
  where id = p_event_id;
end;
$$;

revoke all on function public.resolve_cancellation_event(uuid, uuid, text, uuid[], numeric) from public, anon, authenticated, service_role;
grant execute on function public.resolve_cancellation_event(uuid, uuid, text, uuid[], numeric) to authenticated;

-- Keep the old callable API safe as well: no bypass for cross-order event IDs.
create or replace function public.apply_cancellation_event(
  p_event_id uuid, p_order_id uuid, p_item_id uuid default null, p_effective_total numeric default null
)
returns void language plpgsql security definer set search_path = public
as $$
begin
  perform public.resolve_cancellation_event(p_event_id, p_order_id,
    case when p_item_id is null then 'full' else 'items' end,
    case when p_item_id is null then '{}'::uuid[] else array[p_item_id] end,
    p_effective_total);
end;
$$;
