import { describe, expect, it } from 'vitest';
import { buildPurchaseSnapshot, type SnapshotItem, type SnapshotOrder } from './snapshot';
import type { UnifiedMailEvent } from '../orders/unified-orders';
const order: SnapshotOrder = { id: 'order', merchant: 'imusic', external_order_id: '123', ordered_at: '2026-12-01', currency: 'CNY', effective_total: '100', fulfillment_status: 'ordered', cancelled_at: null };
const item: SnapshotItem = { id: 'item', order_id: 'order', album_title: 'Album', artist_name: 'Artist', quantity: 1, cancelled_at: null, product_url: null, source_image_url: 'https://imusic.b-cdn.net/images/item/original/369/0602445401369.jpg', merchant_item_id: null };
const event: UnifiedMailEvent = { id: 'event', merchant: 'imusic', event_type: 'order_confirmation', status: 'pending', external_order_id: '456', received_at: '2026-12-01', parse_errors: [], authentication_verified: true, related_order_id: null, manually_cancelled_at: null, parsed_payload: {
  merchant: 'imusic', type: 'order_confirmation', externalOrderId: '456', occurredAt: '2026-12-01T00:00:00.000Z', currency: 'CNY', itemsSubtotal: '100', shippingTotal: '0', shippingMethod: 'Post', taxTotal: '0', total: '100', items: [{ albumTitle: 'Pending', artistName: 'Artist', unitPrice: '100', quantity: 1 }]
} };
describe('private purchase snapshot', () => {
  it('excludes cancelled orders, cancelled items and items outside the selected owner orders', () => {
    expect(buildPurchaseSnapshot([{ ...order, cancelled_at: 'today' }], [item], [], null).purchases).toEqual([]);
    expect(buildPurchaseSnapshot([order], [{ ...item, cancelled_at: 'today' }], [], null).purchases).toEqual([]);
    expect(buildPurchaseSnapshot([], [item], [], null).purchases).toEqual([]);
  });
  it('includes ordered, shipped and received items with historical iMusic identifiers', () => {
    for (const status of ['ordered', 'shipped', 'received'] as const) {
      const snapshot = buildPurchaseSnapshot([{ ...order, fulfillment_status: status }], [item], [], '2026-12-01');
      expect(snapshot.purchases[0].status).toBe(status);
      expect(snapshot.purchases[0].barcode).toBe('00602445401369');
      expect(snapshot.purchases[0]).not.toHaveProperty('source_image_url');
      expect(snapshot.purchases[0]).not.toHaveProperty('effective_total');
    }
  });
  it('includes pending confirmations but respects manual cancellation and ignored events', () => {
    expect(buildPurchaseSnapshot([], [], [event], null).purchases[0].status).toBe('pending_import');
    expect(buildPurchaseSnapshot([], [], [{ ...event, manually_cancelled_at: 'today' }], null).purchases).toEqual([]);
    expect(buildPurchaseSnapshot([], [], [{ ...event, status: 'ignored' }], null).purchases).toEqual([]);
  });
  it('does not revive a cancelled stored order from an older confirmation', () => {
    expect(buildPurchaseSnapshot([{ ...order, external_order_id: '456', cancelled_at: 'today' }], [item], [event], null).purchases).toEqual([]);
  });
  it('does not duplicate an imported order with its confirmation', () => {
    expect(buildPurchaseSnapshot([{ ...order, external_order_id: '456' }], [item], [event], null).purchases).toHaveLength(1);
  });
  it('excludes pending orders with trusted cancellation events', () => {
    expect(buildPurchaseSnapshot([], [], [event, { ...event, id: 'cancel', event_type: 'cancellation', parsed_payload: { type: 'cancellation', cancellationScope: 'full', merchant: 'imusic', externalOrderId: '456', occurredAt: '2026-12-02T00:00:00.000Z' } }], null).purchases).toEqual([]);
  });
});
