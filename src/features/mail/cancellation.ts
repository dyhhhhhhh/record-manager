import type { CancellationPayload } from "@/types/domain";

export function imusicCancellation(text: string, orderId: string): Pick<CancellationPayload, "cancellationScope" | "cancelledItems"> {
  const supplierCancellation = new RegExp(`\\bfollowing item\\(s\\) on your order ${orderId}\\b[\\s\\S]{0,300}we have cancel(?:led|ed) it from your order\\b`, "i").test(text);
  const partial = supplierCancellation || /\b(?:partial(?:ly)?|remaining|following items? (?:has|have) been cancel|items? (?:in|from) your order)\b/i.test(text);
  const full = new RegExp(`\\byour (?:entire )?order (?:no\\.?\\s*|number\\s*:?\\s*|#)${orderId}\\s+has been cancel(?:led|ed) and will not be delivered\\b`, "i").test(text);
  const cancelledItems = text.split(/\r?\n/).flatMap((line) => {
    const match = line.trim().match(/^(\d+)\s+pc\.\s+(?:cancelled\s+[a-z]{3}\s+\d{1,2}\s+\d{2}:\d{2}\s+)?(.+)$/i);
    if (!match || !Number.isSafeInteger(Number(match[1])) || Number(match[1]) < 1) return [];
    const parts = match[2].split(" · ");
    return [{ albumTitle: parts.length === 2 ? parts[1] : match[2], artistName: parts.length === 2 ? parts[0] : "未知艺人", quantity: Number(match[1]) }];
  });
  return {
    cancellationScope: full && !partial ? "full" : partial && cancelledItems.length ? "items" : "unknown",
    // These lines may describe an original order, so only use them as candidates, never automatic item updates.
    cancelledItems: full || partial ? cancelledItems : []
  };
}

export function isExplicitFullCancellation(payload: unknown): boolean {
  return Boolean(payload && typeof payload === "object" && "type" in payload && payload.type === "cancellation"
    && "cancellationScope" in payload && payload.cancellationScope === "full");
}

type StoredCancellationItem = {
  id: string; album_title: string; artist_name: string; quantity: number;
  merchant_item_id?: string | null; product_url?: string | null; cancelled_at: string | null;
};

function normalize(value: string) { return value.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase(); }
function productKey(value?: string | null) {
  try {
    const url = new URL(value ?? "");
    const hmvId = url.hostname === "www.hmv.co.jp" && url.pathname.match(/\/(?:en\/)?product\/detail\/(\d+)\/?$/)?.[1];
    return hmvId ? `hmv:${hmvId}` : `${url.origin}${url.pathname}`;
  } catch { return null; }
}

export function suggestCancellationItems(payload: CancellationPayload, stored: StoredCancellationItem[]) {
  const candidates = payload.cancelledItems ?? [];
  const selected = new Set<string>();
  const duplicate = new Set<string>();
  const unmatched: string[] = [];
  for (const item of candidates) {
    const matches = stored.filter((row) => {
      if (row.cancelled_at || row.quantity !== item.quantity) return false;
      if (item.merchantItemId && row.merchant_item_id) return normalize(item.merchantItemId) === normalize(row.merchant_item_id);
      if (item.productUrl && row.product_url) return productKey(item.productUrl) === productKey(row.product_url);
      return item.artistName !== "未知艺人" && normalize(item.artistName) === normalize(row.artist_name)
        && normalize(item.albumTitle) === normalize(row.album_title);
    });
    if (matches.length === 1 && !selected.has(matches[0].id) && !duplicate.has(matches[0].id)) selected.add(matches[0].id);
    else {
      if (matches.length === 1) { selected.delete(matches[0].id); duplicate.add(matches[0].id); }
      unmatched.push(`${item.artistName} · ${item.albumTitle} × ${item.quantity}`);
    }
  }
  return { selectedIds: [...selected], unmatched };
}
