import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import { parseImusicMessage } from './imusic-parser';
import { parseHmvMessage } from './hmv-parser';
import { imusicCancellation, suggestCancellationItems } from './cancellation';
const fixture = (name: string) => readFile(`src/features/mail/fixtures/${name}`, 'utf8');
describe('cancellation scope and item suggestions', () => {
  it('accepts an explicit, order-number-bound whole-order cancellation', async () => {
    expect(await parseImusicMessage(await fixture('order-cancelled.eml'))).toMatchObject({ cancellationScope: 'full' });
    expect(imusicCancellation('Your order no. 2 has been cancelled and will not be delivered.', '1').cancellationScope).toBe('unknown');
    expect(imusicCancellation('Your order no. 1 has been cancelled.', '1').cancellationScope).toBe('unknown');
  });
  it('never infers a full cancellation from the subject or item list', async () => {
    const source = (await fixture('order-cancelled.eml')).replace('your order no. 90000003 has been cancelled and will not be delivered.', 'some items are no longer available.');
    expect(await parseImusicMessage(source)).toMatchObject({ cancellationScope: 'unknown', cancelledItems: [] });
  });
  it('treats contradictory or partial wording conservatively', () => {
    expect(imusicCancellation('Your order no. 1 has been cancelled and will not be delivered. Remaining items will ship.\n1 pc. Artist · Album', '1')).toMatchObject({ cancellationScope: 'items', cancelledItems: [{ albumTitle: 'Album', artistName: 'Artist', quantity: 1 }] });
  });
  it('treats HMV cancellation rows as item-scoped, never as proof of the whole order', async () => {
    const payload = await parseHmvMessage(await fixture('hmv-order-cancelled.eml'));
    expect(payload).toMatchObject({ cancellationScope: 'items' });
    if (payload?.type === 'cancellation') expect(payload.cancelledItems).toHaveLength(10);
  });
  it('excludes shipped HMV rows from cancelled item hints and candidates', async () => {
    const source = (await fixture('hmv-order-cancelled.eml')).replace('Status      : Cancelled', 'Status      : Shipped');
    const payload = await parseHmvMessage(source);
    if (payload?.type !== 'cancellation') throw new Error('expected cancellation');
    expect(payload.cancelledItems).toHaveLength(9);
    expect(payload.items.some((item) => item.albumTitle === 'Cancelled Album 1')).toBe(false);
  });
  it('does not guess scope when HMV item statuses are absent', async () => {
    const source = (await fixture('hmv-order-cancelled.eml')).replaceAll('Status      : Cancelled', '');
    expect(await parseHmvMessage(source)).toMatchObject({ cancellationScope: 'unknown', cancelledItems: [] });
  });
  it('does not invent quantity one when HMV cancellation quantities are absent', async () => {
    const source = (await fixture('hmv-order-cancelled.eml')).replaceAll('Quantity    : 1', '');
    expect(await parseHmvMessage(source)).toMatchObject({ cancellationScope: 'unknown', cancelledItems: [] });
  });
  const row = { id: 'one', album_title: 'Album', artist_name: 'Artist', quantity: 1, cancelled_at: null };
  const payload = { merchant: 'hmv' as const, type: 'cancellation' as const, externalOrderId: '1', occurredAt: '2026-12-02T00:00:00.000Z', cancellationScope: 'items' as const, itemHints: [], items: [], cancelledItems: [{ albumTitle: 'Album', artistName: 'Artist', quantity: 1 }] };
  it('only preselects a unique exact identity and quantity match', () => {
    expect(suggestCancellationItems(payload, [row]).selectedIds).toEqual(['one']);
    for (const rows of [[row, { ...row, id: 'two' }], [{ ...row, quantity: 2 }], [{ ...row, cancelled_at: 'today' }], [{ ...row, artist_name: 'Different' }]]) {
      expect(suggestCancellationItems(payload, rows).selectedIds).toEqual([]);
    }
    expect(suggestCancellationItems({ ...payload, cancelledItems: [...payload.cancelledItems, ...payload.cancelledItems] }, [row]).selectedIds).toEqual([]);
  });
});

describe('HMV manufacturer discontinuation template', () => {
  const source = (rows: string) => `From: info@hmv.co.jp\r\nSubject: Cancellation of Your Order\r\nDate: Thu, 03 Dec 2026 10:00:00 +0000\r\n\r\nCancellation(order no.12345)\nThe following title in your order is now deleted and no longer available. For this reason, we have now cancelled this item from your order.\n${rows}`;
  const item = 'Artist: Artist\nTitle: Album\nUnit Price: 1000 yen\nQuantity: 1\n';
  it('reads an explicitly cancelled single item without a Cancelled status row', async () => {
    expect(await parseHmvMessage(source(item))).toMatchObject({ cancellationScope: 'items', cancelledItems: [{ albumTitle: 'Album', quantity: 1 }] });
    expect(await parseHmvMessage(source(item + 'Status: Deleted - No longer available // *About Used item: Already sold out at actual store.'))).toMatchObject({ cancellationScope: 'items', cancelledItems: [{ albumTitle: 'Album', quantity: 1 }] });
  });
  it('does not invent a quantity or select ambiguous or shipped rows', async () => {
    for (const rows of [item.replace('Quantity: 1', ''), item + item, item + 'Status: Shipped']) {
      expect(await parseHmvMessage(source(rows))).toMatchObject({ cancellationScope: 'items', cancelledItems: [] });
    }
  });
});

describe('iMusic supplier partial cancellation', () => {
  it('recognizes the item cancellation subject and removes its timestamp from the item title', async () => {
    const payload = await parseImusicMessage('From: shop@imusic.dk\r\nSubject: Item(s) cancelled on 12345\r\nDate: Thu, 12 Nov 2026 08:32:00 +0000\r\n\r\nWe have been informed that the following item(s) on your order 12345 is/are no longer available from the supplier, for which reason we have cancelled it from your order.\n1 pc. cancelled Nov 12 08:32 Artist · Album');
    expect(payload).toMatchObject({ externalOrderId: '12345', cancellationScope: 'items', cancelledItems: [{ albumTitle: 'Album', artistName: 'Artist', quantity: 1 }] });
  });
  it('does not accept a supplier cancellation for a different order', () => {
    expect(imusicCancellation('The following item(s) on your order 99999 is unavailable, for which reason we have cancelled it from your order.\n1 pc. cancelled Nov 12 08:32 Artist · Album', '12345')).toMatchObject({ cancellationScope: 'unknown', cancelledItems: [] });
  });
});
