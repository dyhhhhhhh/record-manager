import { beforeEach, describe, expect, it } from 'vitest';
import { extractPageProducts } from '../../../extension/src/extract';
describe('shopping page extraction', () => {
  beforeEach(() => { document.body.innerHTML = ''; });
  it('extracts the current product JSON-LD, not recommendations', () => {
    document.body.innerHTML = `<h1>Album</h1><script type="application/ld+json">{"@graph":[{"@type":"Product","url":"https://www.hmv.co.jp/product/detail/1","name":"Current album","gtin13":"0602445401369"},{"@type":"Product","url":"https://www.hmv.co.jp/product/detail/2","name":"Recommended album","gtin13":"0634904064716"}]}</script>`;
    const results = extractPageProducts(document, 'https://www.hmv.co.jp/product/detail/1');
    expect(results).toHaveLength(1);
    expect(results[0].candidate.title).toBe('Current album');
    expect(results[0].candidate.barcode).toBe('0602445401369');
  });
  it('keeps separate cart variants, deduplicates links, and excludes recommendations', () => {
    document.body.innerHTML = `<main><a href="https://madebymutant.com/products/a?variant=1">Album blue</a><a href="https://madebymutant.com/products/a?variant=1">Album blue</a><a href="https://madebymutant.com/products/a?variant=2">Album red</a><product-recommendations><a href="https://madebymutant.com/products/b">Other</a></product-recommendations></main>`;
    expect(extractPageProducts(document, 'https://madebymutant.com/cart')).toHaveLength(2);
  });
  it('rescans a cart drawer when its contents change', () => {
    document.body.innerHTML = '<cart-drawer><a href="https://www.cdjapan.co.jp/product/ABC-123">First</a></cart-drawer>';
    expect(extractPageProducts(document, 'https://www.cdjapan.co.jp/')[0].candidate.title).toBe('First');
    document.querySelector('a')!.textContent = 'Second';
    expect(extractPageProducts(document, 'https://www.cdjapan.co.jp/')[0].candidate.title).toBe('Second');
  });
  it('does not mark arbitrary catalog/listing links or unsupported sites', () => {
    document.body.innerHTML = '<a href="https://imusic.co/music/0602445401369/album">Album</a>';
    expect(extractPageProducts(document, 'https://imusic.co/')).toEqual([]);
    expect(extractPageProducts(document, 'https://example.com/cart')).toEqual([]);
  });
});
