import { albumName, imusicBarcode, normalizeBarcode, normalizeName, productIdentity, type ProductCandidate } from "./identity";
import type { Purchase } from "./schema";

export type PurchaseMatch = { purchase: Purchase; confidence: "exact" | "possible"; reason: string };

export function matchPurchases(candidate: ProductCandidate, purchases: readonly Purchase[]): PurchaseMatch[] {
  const identity = productIdentity(candidate.url);
  const barcode = normalizeBarcode(candidate.barcode) ?? imusicBarcode(null, candidate.url);
  const title = albumName(candidate.title);
  const artist = normalizeName(candidate.artist ?? "");
  const matches: PurchaseMatch[] = [];
  for (const purchase of purchases) {
    const owned = productIdentity(purchase.productUrl ?? "");
    let exactReason: string | null = null;
    let possibleReason: string | null = null;
    const ownedBarcode = normalizeBarcode(purchase.barcode);
    const conflictingBarcodes = Boolean(barcode && ownedBarcode && barcode !== ownedBarcode);
    if (barcode && barcode === ownedBarcode) exactReason = "商品条码相同";
    if (identity && owned && identity.key === owned.key) {
      if (!identity.variable || (identity.variant && owned.variant && identity.variant === owned.variant)) exactReason ??= "同一商店的商品标识相同";
      else possibleReason = "同一商品页面，需核对所选版本";
    }
    if (identity?.merchant === "cdjapan" && purchase.merchant === "cdjapan"
      && identity.key === `cdjapan:${purchase.merchantItemId?.toUpperCase()}`) exactReason ??= "CDJapan 商品编号相同";
    const ownedTitle = albumName(purchase.title);
    const ownedArtist = normalizeName(purchase.artist);
    const knownArtist = ownedArtist && ownedArtist !== "未知艺人";
    const artistConflict = Boolean(artist && knownArtist && artist !== ownedArtist);
    const combined = albumName(candidate.title);
    if (!artistConflict && ownedTitle.length >= 3 && (title === ownedTitle
      || (knownArtist && [ `${ownedArtist} ${ownedTitle}`, `${ownedTitle} ${ownedArtist}` ].includes(combined)))) {
      possibleReason ??= "专辑名称相同，版本尚未确认";
    }
    if (conflictingBarcodes && exactReason) {
      exactReason = null;
      possibleReason = "商品页面相同但条码不同，请核对版本";
    }
    if (exactReason || possibleReason) matches.push({
      purchase,
      confidence: exactReason && purchase.status !== "pending_import" ? "exact" : "possible",
      reason: purchase.status === "pending_import" ? "已有下单邮件，尚未导入订单簿" : exactReason ?? possibleReason!
    });
  }
  return matches.sort((a, b) => Number(b.confidence === "exact") - Number(a.confidence === "exact")
    || b.purchase.orderedAt.localeCompare(a.purchase.orderedAt));
}
