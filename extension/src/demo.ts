import { matchPurchases } from '../../src/features/purchase-check/match';
import type { Purchase } from '../../src/features/purchase-check/schema';
// Fixed synthetic examples; this page never reads extension storage or the server.
const purchases: Purchase[] = [{ id: 'demo', merchant: 'imusic', orderNumber: 'DEMO-001', orderedAt: '2026-12-01', status: 'ordered', title: 'Dawn FM', artist: 'The Weeknd', quantity: 1, productUrl: 'https://imusic.co/music/0602445401369/dawn-fm', barcode: '0602445401369', merchantItemId: null }];
const examples = [
  { heading: '同条码的商品', candidate: { url: 'https://imusic.co/music/0602445401369/dawn-fm', title: 'Dawn FM' } },
  { heading: '同专辑，版本待核对', candidate: { url: 'https://madebymutant.com/products/demo-dawn', title: 'Dawn FM (CD)' } },
  { heading: '没有匹配记录', candidate: { url: 'https://madebymutant.com/products/demo-other', title: 'Another Album' } }
];
const root = document.querySelector('#examples')!;
for (const example of examples) {
  const matches = matchPurchases(example.candidate, purchases);
  const article = document.createElement('article');
  const heading = document.createElement('h2'); heading.textContent = example.heading;
  const title = document.createElement('p'); title.textContent = example.candidate.title;
  const status = document.createElement('p'); status.className = `status ${matches[0]?.confidence ?? 'neutral'}`;
  status.textContent = matches[0]?.confidence === 'exact' ? '已购买' : matches.length ? '可能重复 · 请核对版本' : '未找到购买记录';
  const detail = document.createElement('p'); detail.className = 'detail';
  detail.textContent = matches.length ? `示例订单 DEMO-001 · 未发货 · 1 件。${matches[0].reason}` : '未找到不代表从未购买：缺少商品标识或未同步的邮件可能无法匹配。';
  article.append(heading, title, status, detail); root.append(article);
}
