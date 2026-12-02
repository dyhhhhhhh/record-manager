import { buildUnifiedOrderRows, type UnifiedMailEvent, type UnifiedStoredOrder } from "@/features/orders/unified-orders";
import { imusicBarcode } from "./identity";
import { purchaseSnapshotSchema, type Purchase, type PurchaseSnapshot } from "./schema";

export type SnapshotOrder = Omit<UnifiedStoredOrder, "order_items">;
export type SnapshotItem = {
  id: string; order_id: string; album_title: string; artist_name: string;
  quantity: number; cancelled_at: string | null; product_url: string | null;
  source_image_url: string | null; merchant_item_id: string | null;
};

export function buildPurchaseSnapshot(orders: SnapshotOrder[], items: SnapshotItem[], events: UnifiedMailEvent[], mailSyncedAt: string | null, now = new Date()): PurchaseSnapshot {
  const byId = new Map(orders.map((order) => [order.id, order]));
  const purchases: Purchase[] = items.flatMap((item) => {
    const order = byId.get(item.order_id);
    if (!order || order.cancelled_at || item.cancelled_at) return [];
    return [{
      id: item.id, merchant: order.merchant, orderNumber: order.external_order_id,
      orderedAt: order.ordered_at, status: order.fulfillment_status, title: item.album_title,
      artist: item.artist_name, quantity: item.quantity, productUrl: item.product_url,
      barcode: order.merchant === "imusic" ? imusicBarcode(item.source_image_url, item.product_url) : null,
      merchantItemId: item.merchant_item_id
    }];
  });
  // Unimported confirmations also matter: buying again before import is a common mistake.
  for (const row of buildUnifiedOrderRows(events, orders.map((order) => ({ ...order, order_items: [] })))) {
    if (row.orderId || row.state === "cancelled" || !row.canImport || !row.payload) continue;
    row.payload.items.forEach((item, index) => purchases.push({
      id: `${row.confirmationEventId}:${index}`, merchant: row.merchant, orderNumber: row.externalOrderId,
      orderedAt: row.orderedAt, status: "pending_import", title: item.albumTitle,
      artist: item.artistName, quantity: item.quantity, productUrl: item.productUrl ?? null,
      barcode: row.merchant === "imusic" ? imusicBarcode(item.imageUrl, item.productUrl) : null,
      merchantItemId: item.merchantItemId ?? null
    }));
  }
  return purchaseSnapshotSchema.parse({ version: 1, generatedAt: now.toISOString(), mailSyncedAt, purchases });
}
