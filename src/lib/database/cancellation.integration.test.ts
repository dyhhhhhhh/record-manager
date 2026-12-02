// @vitest-environment node
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

const owner = '00000000-0000-4000-8000-000000000001';
const order = '00000000-0000-4000-8000-000000000010';
const otherOrder = '00000000-0000-4000-8000-000000000011';
const event = '00000000-0000-4000-8000-000000000020';
const first = '00000000-0000-4000-8000-000000000031';
const second = '00000000-0000-4000-8000-000000000032';
let db: PGlite;
const apply = (mode: string, ids: string[], total: string | null = '110', target = order) => db.query(
  'select public.resolve_cancellation_event($1::uuid,$2::uuid,$3,$4::uuid[],$5::numeric)', [event, target, mode, ids, total]
);
const rows = async (table: string) => (await db.query(`select * from ${table} order by id`)).rows as Array<Record<string, unknown>>;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema auth;
    create function auth.uid() returns uuid language sql as $$ select nullif(current_setting('test.user', true),'')::uuid $$;
    create function auth.role() returns text language sql as $$ select 'authenticated'::text $$;
    create function public.is_app_owner() returns boolean language sql as $$ select auth.uid() = '${owner}'::uuid $$;
    create type public.fulfillment_status as enum ('ordered','shipped','received');
    create table public.orders(id uuid primary key default gen_random_uuid(), user_id uuid, merchant text, external_order_id text,
      ordered_at timestamptz, currency text, items_subtotal numeric, shipping_total numeric, additional_fee_total numeric,
      shipping_method text, discount_total numeric, tax_total numeric, original_total numeric, effective_total numeric,
      fulfillment_status public.fulfillment_status default 'ordered', cancelled_at timestamptz);
    create table public.order_items(id uuid primary key, order_id uuid references orders, merchant_item_id text, album_title text,
      artist_name text, unit_price numeric, quantity integer, source_image_url text, product_url text, cancelled_at timestamptz);
    create table public.mail_events(id uuid primary key, user_id uuid, merchant text, external_order_id text, event_type text,
      status text, parsed_payload jsonb default '{}', parse_errors jsonb default '[]', authentication_verified boolean default true,
      related_order_id uuid, applied_at timestamptz, received_at timestamptz default now(), manually_cancelled_at timestamptz);
    create function public.refresh_cdjapan_shipment_coverage(uuid,text) returns void language sql as $$ select $$;
  `);
  await db.exec(await readFile('supabase/migrations/202612020001_cancellation_review.sql', 'utf8'));
}, 20000);
afterAll(async () => { await db?.close(); });
beforeEach(async () => {
  await db.exec(`truncate order_items,orders,mail_events; select set_config('test.user','${owner}',false);
    insert into orders(id,user_id,merchant,external_order_id,currency,original_total,effective_total) values
      ('${order}','${owner}','hmv','123','JPY',210,210), ('${otherOrder}','${owner}','hmv','456','JPY',200,200);
    insert into order_items(id,order_id,album_title,artist_name,unit_price,quantity) values
      ('${first}','${order}','First','Artist',100,1), ('${second}','${order}','Second','Artist',100,1);
    insert into mail_events(id,user_id,merchant,external_order_id,event_type,status,parsed_payload) values
      ('${event}','${owner}','hmv','123','cancellation','pending','{"type":"cancellation","cancellationScope":"items"}');`);
});

describe('cancellation SQL transaction behavior', () => {
  it('does not automatically cancel a partial or legacy unknown event', async () => {
    for (const payload of [{ cancellationScope: 'items' }, {}]) {
      await db.query('update mail_events set parsed_payload=$1::jsonb', [JSON.stringify(payload)]);
      await db.query('select public.apply_mail_event_status($1::uuid,$2::uuid)', [owner, event]);
      expect((await rows('orders'))[0].cancelled_at).toBeNull();
      expect((await rows('mail_events'))[0].status).toBe('pending');
      expect((await rows('order_items')).every((row) => row.cancelled_at === null)).toBe(true);
    }
  });
  it('automatically applies a verified explicit full cancellation', async () => {
    await db.exec(`update mail_events set parsed_payload='{"cancellationScope":"full"}'`);
    await db.query('select public.apply_mail_event_status($1::uuid,$2::uuid)', [owner, event]);
    expect((await rows('orders'))[0].cancelled_at).not.toBeNull();
    expect((await rows('mail_events'))[0].status).toBe('applied');
  });
  it('requires sender verification for automatic full cancellation', async () => {
    await db.exec(`update mail_events set parsed_payload='{"cancellationScope":"full"}', authentication_verified=false`);
    await expect(db.query('select public.apply_mail_event_status($1::uuid,$2::uuid)', [owner, event])).rejects.toThrow('unverified');
    expect((await rows('orders'))[0].cancelled_at).toBeNull();
  });
  it('atomically cancels selected rows and saves the reviewed amount and audit record', async () => {
    await apply('items', [first]);
    const items = await rows('order_items');
    expect(items[0].cancelled_at).not.toBeNull(); expect(items[1].cancelled_at).toBeNull();
    expect((await rows('orders'))[0]).toMatchObject({ cancelled_at: null, effective_total: '110', original_total: '210' });
    expect((await rows('mail_events'))[0]).toMatchObject({ status: 'applied', cancellation_resolution: { mode: 'items', itemIds: [first], effectiveTotal: 110 } });
    await expect(apply('items', [second])).rejects.toThrow('already resolved');
    expect((await rows('order_items'))[1].cancelled_at).toBeNull();
  });
  it('rejects a cross-order event or an invalid selection without changing any rows', async () => {
    await expect(apply('full', [], '0', otherOrder)).rejects.toThrow('does not belong');
    for (const ids of [[], [first, first], [first, event], [first, second]]) await expect(apply('items', ids)).rejects.toThrow();
    expect((await rows('orders'))[0].effective_total).toBe('210');
    expect((await rows('mail_events'))[0].status).toBe('pending');
    expect((await rows('order_items')).every((row) => row.cancelled_at === null)).toBe(true);
  });
  it('requires a valid final amount even for whole-order review', async () => {
    for (const total of [null, '-1', '1.123', 'NaN']) await expect(apply('full', [], total)).rejects.toThrow('valid final');
    await apply('full', [], '0');
    expect((await rows('orders'))[0]).toMatchObject({ effective_total: '0' });
    expect((await rows('orders'))[0].cancelled_at).not.toBeNull();
  });
  it('ignores a notice without changing purchase or payment state', async () => {
    await apply('ignore', [], null);
    expect((await rows('mail_events'))[0].status).toBe('ignored');
    expect((await rows('orders'))[0]).toMatchObject({ cancelled_at: null, effective_total: '210' });
  });
  it('rejects other users and anonymous callers', async () => {
    for (const user of [otherOrder, '']) {
      await db.query("select set_config('test.user',$1,false)", [user]);
      await expect(apply('items', [first])).rejects.toThrow('not allowed');
    }
  });
  it('does not retain the legacy RPC cross-order cancellation bypass', async () => {
    await expect(db.query('select public.apply_cancellation_event($1::uuid,$2::uuid,null,0)', [event, otherOrder])).rejects.toThrow('does not belong');
  });
  it('allows importing a confirmation with partial cancellation, but rejects explicit full cancellation', async () => {
    const confirmationId = '00000000-0000-4000-8000-000000000099';
    await db.exec(`delete from order_items; delete from orders; insert into mail_events(id,user_id,merchant,external_order_id,event_type,status)
      values ('${confirmationId}','${owner}','hmv','123','order_confirmation','pending');`);
    const importOrder = () => db.query(`select public.confirm_order_event($1::uuid,'123',now(),'JPY',100,10,0,'post',0,0,110,$2::jsonb)`,
      [confirmationId, JSON.stringify([{ id: first, albumTitle: 'First', artistName: 'Artist', unitPrice: '100', quantity: 1 }])]);
    await db.exec(`update mail_events set parsed_payload='{"cancellationScope":"full"}' where id='${event}'`);
    await expect(importOrder()).rejects.toThrow('cancelled orders cannot be imported');
    await db.exec(`update mail_events set parsed_payload='{"cancellationScope":"items"}' where id='${event}'`);
    await importOrder();
    expect(await rows('orders')).toHaveLength(1);
    expect((await rows('mail_events')).find((row) => row.id === event)?.status).toBe('pending');
  });
});
