import type { Merchant } from "@/types/domain";

export type ProductCandidate = {
  url: string;
  title: string;
  artist?: string;
  barcode?: string;
};

export function merchantForUrl(value: string): Merchant | null {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password) return null;
    const host = url.hostname.replace(/^www\./, "");
    if (["imusic.co", "imusic.dk", "imusic.de", "imusic.uk", "imusic.fr"].includes(host)) return "imusic";
    if (host === "hmv.co.jp") return "hmv";
    if (host === "cdjapan.co.jp") return "cdjapan";
    if (host === "madebymutant.com") return "mutant";
    if (host === "blackscreenrecords.com") return "black_screen";
    if (["lacedrecords.co", "lacedrecords.com", "lacedmusic.com"].includes(host)) return "laced";
  } catch { /* Not a supported product URL. */ }
  return null;
}

export function productIdentity(value: string) {
  const merchant = merchantForUrl(value);
  if (!merchant) return null;
  const url = new URL(value);
  let id: string | undefined;
  if (merchant === "imusic") id = url.pathname.match(/^\/(?:music|vinyl|cd)\/(\d{8,14})(?:\/|$)/i)?.[1];
  else if (merchant === "hmv") id = url.pathname.match(/\/product\/detail\/(\d+)/i)?.[1]
    ?? url.pathname.match(/\/item_[^/]*_(\d+)\/?$/i)?.[1];
  else if (merchant === "cdjapan") id = url.pathname.match(/^\/product\/([\w.-]+)\/?$/)?.[1]?.toUpperCase();
  else id = url.pathname.match(/\/products\/([^/]+)\/?$/)?.[1];
  if (!id) return null;
  const variant = url.searchParams.get("variant");
  const variable = ["mutant", "black_screen", "laced"].includes(merchant);
  return { merchant, key: `${merchant}:${id}`, variant, variable };
}

export function normalizeBarcode(value?: string | null) {
  const digits = value?.replace(/[\s-]/g, "") ?? "";
  if (!/^(?:\d{8}|\d{12}|\d{13}|\d{14})$/.test(digits)) return null;
  let sum = 0;
  for (let i = digits.length - 2, weight = 3; i >= 0; i--, weight = 4 - weight) sum += Number(digits[i]) * weight;
  if ((10 - sum % 10) % 10 !== Number(digits.at(-1))) return null;
  return digits.padStart(14, "0");
}

export function imusicBarcode(imageUrl?: string | null, productUrl?: string | null) {
  const product = productUrl ? productIdentity(productUrl) : null;
  if (product?.merchant === "imusic") return normalizeBarcode(product.key.split(":")[1]);
  try {
    const image = new URL(imageUrl ?? "");
    if (image.protocol === "https:" && ["imusic.b-cdn.net", "imusic-static.b-cdn.net"].includes(image.hostname)) {
      return normalizeBarcode(image.pathname.match(/\/images\/item\/.*\/(\d+)\.(?:jpg|png|webp)$/i)?.[1]);
    }
  } catch { /* Older orders may have no source image. */ }
  return null;
}

export function normalizeName(value: string) {
  return value.normalize("NFKC").toLowerCase().replace(/[’‘]/g, "'").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

export function albumName(value: string) {
  return normalizeName(value.replace(/\[[^\]]*(?:edition|vinyl|限定|盤)[^\]]*\]/gi, "")
    .replace(/\((?:\d{4}|\d*\s*(?:lp|cd|vinyl)|[^)]*(?:edition|vinyl|限定盤))\)/gi, "")
    .replace(/\b(?:vinyl|\d*lp|\d*cd)\b/gi, ""));
}
