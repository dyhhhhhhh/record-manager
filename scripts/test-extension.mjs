import assert from 'node:assert/strict';
import { chromium, expect } from '@playwright/test';
import { mkdtemp, mkdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve, join } from 'node:path';

const profile = await mkdtemp(join(tmpdir(), 'pressed-extension-'));
const store = process.env.PRESSED_TEST_STORE === '1';
const origin = store ? 'https://record-manager-three.vercel.app' : 'http://localhost:3000';
const extension = resolve(store ? 'dist/extension-store' : 'dist/extension');
const artifacts = resolve(store ? 'dist/store-assets' : 'dist/extension-preview');
await mkdir(artifacts, { recursive: true });
let context;
try {
  context = await chromium.launchPersistentContext(profile, {
    channel: 'chromium', headless: true, timezoneId: 'Asia/Shanghai', viewport: { width: 1280, height: 800 },
    args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`]
  });
  let snapshot = {
    version: 1, generatedAt: new Date().toISOString(), mailSyncedAt: new Date().toISOString(),
    purchases: [{ id: 'demo', merchant: 'imusic', orderNumber: 'DEMO-001', orderedAt: '2026-12-01',
      status: 'ordered', title: 'Dawn FM (LP) [Silver Vinyl edition]', artist: 'The Weeknd', quantity: 1,
      productUrl: 'https://imusic.co/music/0602445401369/the-weeknd-dawn-fm', barcode: '0602445401369', merchantItemId: null }]
  };
  let failSync = false;
  await context.route(`${origin}/**`, (route) => {
    if (route.request().url().includes('/api/extension/library')) return route.fulfill({
      status: failSync ? 503 : 200, contentType: 'application/json', body: JSON.stringify(snapshot)
    });
    return route.fulfill({ contentType: 'text/html; charset=utf-8', body: '<!doctype html><h1>Pressed 测试订单簿</h1>' });
  });
  await context.route('https://imusic.co/**', (route) => route.fulfill({ contentType: 'text/html; charset=utf-8', body: `<!doctype html><html lang="zh-CN"><head><title>商品页 · 测试样本</title><style>body{margin:60px auto;max-width:850px;font:16px/1.6 sans-serif;color:#17201b}h1{font-size:32px}button{padding:12px 24px}small{color:#666}</style></head><body><small>iMusic · 商品页测试样本（非真实网页）</small><h1>The Weeknd · Dawn FM</h1><p>Silver Vinyl edition · LP</p><p>CNY 129.00</p><button>加入购物车（演示）</button></body></html>` }));
  await context.route('https://madebymutant.com/**', (route) => route.fulfill({ contentType: 'text/html; charset=utf-8', body: '<!doctype html><html><body><main><h1>购物车 · 测试样本</h1><div><a href="https://madebymutant.com/products/dawn?variant=1">Dawn FM (CD)</a></div><div><a href="https://madebymutant.com/products/other">Different Album</a></div></main></body></html>' }));
  const worker = context.serviceWorkers()[0] ?? await context.waitForEvent('serviceworker');
  const id = new URL(worker.url()).host;
  const app = await context.newPage(); await app.goto(`${origin}/orders`);
  const popup = await context.newPage(); await popup.setViewportSize({ width: 380, height: 650 });
  await popup.goto(`chrome-extension://${id}/popup.html`);
  if (!store) await popup.locator('#origin').selectOption(origin);
  else await expect(popup.locator('#origin option')).toHaveCount(1);
  await popup.locator('#sync').click();
  try { await popup.getByText(/1 条有效商品记录/).waitFor({ timeout: 10000 }); }
  catch (error) { console.error(await popup.locator('body').innerText()); throw error; }
  await popup.screenshot({ path: join(artifacts, 'popup.png') });
  const product = await context.newPage();
  await product.goto('https://imusic.co/music/0602445401369/the-weeknd-dawn-fm');
  await product.locator('pressed-purchase-hint').waitFor();
  const cdp = await context.newCDPSession(product);
  const names = async () => (await cdp.send('Accessibility.getFullAXTree')).nodes.map((node) => node.name?.value ?? '').join('\n');
  assert.match(await names(), /已购买/);
  assert.match(await names(), /DEMO-001/);
  await product.screenshot({ path: join(artifacts, 'product.png'), fullPage: true });
  assert.equal(await product.locator('pressed-purchase-hint').evaluate((host) => host.shadowRoot), null);
  const cart = await context.newPage(); await cart.goto('https://madebymutant.com/cart');
  await cart.locator('pressed-purchase-hint').first().waitFor();
  const cartCdp = await context.newCDPSession(cart);
  const cartNames = (await cartCdp.send('Accessibility.getFullAXTree')).nodes.map((node) => node.name?.value ?? '').join('\n');
  assert.match(cartNames, /可能重复/);
  assert.match(cartNames, /未找到购买记录/);
  await cart.screenshot({ path: join(artifacts, 'cart.png'), fullPage: true });
  if (store) {
    const demo = await context.newPage();
    await demo.goto(`chrome-extension://${id}/demo.html`);
    await expect(demo.getByText('已购买', { exact: true })).toBeVisible();
    await expect(demo.getByText('可能重复 · 请核对版本', { exact: true })).toBeVisible();
    await demo.screenshot({ path: join(artifacts, 'demo.png') });
  }
  // A failed sync retains the last complete snapshot and reports the failure.
  failSync = true;
  await popup.locator('#sync').click(); await popup.locator('#error:not([hidden])').waitFor();
  assert.match(await popup.locator('#status').innerText(), /1 条有效商品记录/);
  // The cancelled item disappears on the next successful snapshot.
  failSync = false; snapshot = { ...snapshot, purchases: [] };
  await popup.locator('#sync').click(); await popup.getByText(/0 条有效商品记录/).waitFor();
  await expect.poll(names).toMatch(/未找到购买记录/);
  assert.match(await names(), /未找到购买记录/);
  assert.doesNotMatch(await names(), /DEMO-001/);
  await popup.locator('#clear').click(); await popup.getByText('尚未同步。请先打开并登录订单簿。').waitFor();
  await expect.poll(names).toMatch(/尚未同步订单簿/);
  assert.match(await names(), /尚未同步订单簿/);
  assert.doesNotMatch(await names(), /未找到购买记录/);
  console.log('PASS: installed MV3 extension; popup → authenticated-tab bridge → local snapshot → exact/possible/cart reminders; failed sync preservation; cancelled-item removal; clear control.');
  console.log(`Screenshots (synthetic data): ${artifacts}`);
} finally {
  await context?.close();
  await rm(profile, { recursive: true, force: true });
}
