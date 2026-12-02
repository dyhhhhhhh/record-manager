import { merchantForUrl, productIdentity, type ProductCandidate } from '../../src/features/purchase-check/identity';
export type PageProduct = { candidate: ProductCandidate; anchor: Element };

function text(node: Element | null) { return node?.textContent?.replace(/\s+/g, ' ').trim() ?? ''; }
function productNodes(value: unknown): Record<string, unknown>[] {
  if (Array.isArray(value)) return value.flatMap(productNodes);
  if (!value || typeof value !== 'object') return [];
  const item = value as Record<string, unknown>;
  const type = item['@type'];
  return (type === 'Product' || (Array.isArray(type) && type.includes('Product'))) ? [item]
    : productNodes(item['@graph']);
}
function field(value: unknown): string | undefined {
  return typeof value === 'string' && value.length <= 2000 ? value : undefined;
}

export function extractPageProducts(document: Document, pageUrl: string): PageProduct[] {
  if (!merchantForUrl(pageUrl)) return [];
  const page = new URL(pageUrl);
  const products: PageProduct[] = [];
  const pageIdentity = productIdentity(pageUrl);
  if (pageIdentity) {
    const heading = document.querySelector('h1, [itemprop="name"]');
    const nodes: Record<string, unknown>[] = [];
    for (const script of document.querySelectorAll('script[type="application/ld+json"]')) {
      try { nodes.push(...productNodes(JSON.parse(script.textContent ?? ''))); } catch { /* Malformed merchant JSON is not fatal. */ }
    }
    const node = nodes.find((entry) => {
      const url = field(entry.url) ?? field(entry['@id']);
      try { return url && productIdentity(new URL(url, pageUrl).href)?.key === pageIdentity.key; } catch { return false; }
    }) ?? (nodes.length === 1 && !nodes[0].url ? nodes[0] : undefined);
    const artist = document.querySelector('[itemprop="byArtist"], [itemprop="author"], [data-product-artist]');
    const title = field(node?.name) ?? text(heading);
    if (heading && title) products.push({ anchor: heading, candidate: {
      url: pageUrl, title: title.slice(0, 2000), artist: text(artist).slice(0, 1000) || undefined,
      // Shopify JSON-LD often describes the default variant, not the selected one.
      // Without a verified variant binding, a name/page match must stay "possible".
      barcode: pageIdentity.variable ? undefined : (field(node?.gtin13) ?? field(node?.gtin12) ?? field(node?.gtin14) ?? field(node?.gtin)
        ?? document.querySelector('[itemprop="gtin13"], [itemprop="gtin12"], [itemprop="gtin"]')?.getAttribute('content'))?.slice(0, 30)
    } });
  }
  const cartPage = /(?:^|\/)(?:cart|basket|shoppingcart|shopping-cart|checkout)(?:[/.]|$)/i.test(page.pathname)
    || /(?:^|[?&])(?:mode|action)=cart(?:&|$)/i.test(page.search);
  const roots: ParentNode[] = cartPage ? [document.querySelector('main') ?? document.body]
    : [...document.querySelectorAll('cart-drawer, #CartDrawer, [data-cart-items], .cart-items, #cart, #basket')];
  const seen = new Set<string>();
  for (const root of roots) for (const link of root.querySelectorAll<HTMLAnchorElement>('a[href]')) {
    if (link.closest('pressed-purchase-hint, [data-recommendations], .product-recommendations, product-recommendations')) continue;
    let url: URL;
    try { url = new URL(link.href, pageUrl); } catch { continue; }
    if (url.origin !== page.origin) continue;
    const identity = productIdentity(url.href);
    const title = text(link);
    if (!identity || title.length < 2) continue;
    const key = `${identity.key}:${identity.variant ?? ''}`;
    if (seen.has(key)) continue;
    seen.add(key);
    products.push({ anchor: link, candidate: { url: url.href, title: title.slice(0, 2000) } });
    if (products.length >= 100) return products;
  }
  return products;
}
