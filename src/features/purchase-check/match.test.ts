import { describe, expect, it } from 'vitest';
import { matchPurchases } from './match';
import { normalizeBarcode, productIdentity, merchantForUrl } from './identity';
import type { Purchase } from './schema';
const purchase: Purchase = {
  id: 'item1', merchant: 'imusic', orderNumber: '123', orderedAt: '2026-12-01', status: 'ordered',
  title: 'Dawn FM (LP) (2022) [Silver Vinyl edition]', artist: 'The Weeknd', quantity: 1,
  productUrl: 'https://imusic.co/music/0602445401369/the-weeknd-2022-dawn-fm-lp', barcode: '0602445401369', merchantItemId: null
};
describe('purchase matching', () => {
  it('matches equal GTIN across websites and zero-padded UPC/EAN forms', () => {
    const result = matchPurchases({ url: 'https://www.hmv.co.jp/product/detail/999', title: 'Other language title', barcode: '602445401369' }, [purchase]);
    expect(result[0].confidence).toBe('exact');
    expect(normalizeBarcode('602445401369')).toBe(normalizeBarcode('0602445401369'));
  });
  it('rejects invalid barcode checksums and unsupported hosts', () => {
    expect(normalizeBarcode('0602445401368')).toBeNull();
    expect(merchantForUrl('https://hmv.co.jp.evil.test/')).toBeNull();
    expect(merchantForUrl('https://hmv.co.jp@evil.test/')).toBeNull();
  });
  it('matches iMusic locales and ignores tracking parameters', () => {
    expect(matchPurchases({ url: 'https://imusic.dk/music/0602445401369/new-slug?utm_source=test', title: 'Other' }, [purchase])[0].confidence).toBe('exact');
  });
  it('recognizes HMV slug and detail links as the same product', () => {
    expect(productIdentity('https://www.hmv.co.jp/artist_Artist_000/item_Title_123456')?.key).toBe(productIdentity('https://www.hmv.co.jp/en/product/detail/123456')?.key);
  });
  it('only suggests a title match rather than declaring the edition identical', () => {
    const results = matchPurchases({ url: 'https://madebymutant.com/products/dawn', title: 'Dawn FM (CD)', artist: 'The Weeknd' }, [purchase]);
    expect(results[0].confidence).toBe('possible');
  });
  it('does not conflate two artists with the same album title', () => {
    expect(matchPurchases({ url: 'https://madebymutant.com/products/dawn', title: 'Dawn FM', artist: 'Another Artist' }, [purchase])).toEqual([]);
  });
  it('matches a combined cart artist/title conservatively', () => {
    expect(matchPurchases({ url: 'https://madebymutant.com/products/dawn', title: 'The Weeknd · Dawn FM' }, [purchase])[0].confidence).toBe('possible');
  });
  it('never calls an unimported confirmation already purchased', () => {
    expect(matchPurchases({ url: purchase.productUrl!, title: purchase.title }, [{ ...purchase, status: 'pending_import' }])[0].confidence).toBe('possible');
  });
  it('does not call Shopify product pages exact without a matching variant', () => {
    const owned: Purchase = { ...purchase, merchant: 'mutant', productUrl: 'https://madebymutant.com/products/record?variant=blue', barcode: null };
    for (const suffix of ['', '?variant=red']) {
      expect(matchPurchases({ url: `https://madebymutant.com/products/record${suffix}`, title: 'Title' }, [owned])[0].confidence).toBe('possible');
    }
    expect(matchPurchases({ url: owned.productUrl!, title: 'Title' }, [owned])[0].confidence).toBe('exact');
  });
  it('downgrades a same-page match if trustworthy barcodes conflict', () => {
    expect(matchPurchases({ url: purchase.productUrl!, title: purchase.title, barcode: '0634904064716' }, [purchase])[0].confidence).toBe('possible');
  });
  it('supports CDJapan catalog numbers on older imported items', () => {
    expect(matchPurchases({ url: 'https://www.cdjapan.co.jp/product/ABC-123', title: 'Title' }, [{ ...purchase, merchant: 'cdjapan', productUrl: null, merchantItemId: 'ABC-123', barcode: null }])[0].confidence).toBe('exact');
  });
});
