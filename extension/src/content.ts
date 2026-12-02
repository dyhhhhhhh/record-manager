import { extractPageProducts } from './extract';
import { MERCHANT_LABELS } from '../../src/lib/merchant';
import type { PurchaseMatch } from '../../src/features/purchase-check/match';
import { STATUS_LABELS } from './config';

const style = `
:host { display:block; margin:10px 0; color:#17201b; font:14px/1.5 "Avenir Next","PingFang SC",sans-serif; text-align:left; max-width:540px; }
* { box-sizing:border-box; } details { background:#fffdf7; border:1px solid #dad8ce; border-radius:12px; padding:12px 16px; }
summary { cursor:pointer; font-weight:650; color:#224b38; overflow-wrap:anywhere; }
details.possible summary { color:#805314; } details.neutral summary { color:#535e56; }
p { margin:6px 0 0; color:#535e56; font-size:12px; overflow-wrap:anywhere; } ul { list-style:none; padding:0; margin:12px 0 0; }
li { padding:10px 0; border-top:1px solid #dad8ce; overflow-wrap:anywhere; }
a { color:#224b38; text-decoration:underline; text-underline-offset:3px; } a:hover { color:#17201b; }
summary:focus-visible,a:focus-visible { outline:2px solid #224b38; outline-offset:4px; }
::selection { background:#224b38; color:white; }
`;
type MatchResponse = { ok: boolean; error?: string; origin: string; generatedAt: string | null; mailSyncedAt: string | null; results: PurchaseMatch[][] };
const rendered = new Map<Element, HTMLElement>();
let lastSignature = '';
let busy = false;
let rerun = false;
function date(value: string) { return new Date(value).toLocaleString('zh-CN', { hour12: false }); }
function node<K extends keyof HTMLElementTagNameMap>(tag: K, text?: string) {
  const element = document.createElement(tag);
  if (text) element.textContent = text;
  return element;
}
function render(matches: PurchaseMatch[], response: MatchResponse) {
  const host = document.createElement('pressed-purchase-hint');
  // Closed shadow DOM isolates the reminder and its text from ordinary site selectors.
  const root = host.attachShadow({ mode: 'closed' });
  const css = node('style', style);
  const details = node('details');
  const exact = matches.some((match) => match.confidence === 'exact');
  details.className = exact ? 'exact' : matches.length ? 'possible' : 'neutral';
  const stale = response.generatedAt && Date.now() - Date.parse(response.generatedAt) > 24 * 60 * 60 * 1000;
  const label = !response.generatedAt ? '尚未同步订单簿' : exact ? '已购买' : matches.length ? '可能重复 · 请核对版本' : stale ? '记录待更新 · 未找到购买记录' : '未找到购买记录';
  details.append(node('summary', `Pressed · ${label}`));
  if (matches.length) details.open = true;
  if (!response.generatedAt) details.append(node('p', '点击浏览器工具栏中的 Pressed 插件，登录订单簿并同步。'));
  else {
    details.append(node('p', `${stale ? '记录已超过 24 小时，请更新。' : ''}订单簿快照：${date(response.generatedAt)}`));
    details.append(node('p', response.mailSyncedAt ? `邮箱上次扫描：${date(response.mailSyncedAt)}` : '邮箱尚无同步时间；新订单可能未收录。'));
    if (!matches.length) details.append(node('p', '这不代表从未购买：未同步的邮件或缺少商品标识的记录可能无法匹配。'));
  }
  if (matches.length) {
    const list = node('ul');
    for (const { purchase, reason } of matches) {
      const item = node('li');
      item.append(node('strong', purchase.title), node('p', `${purchase.artist} · ${purchase.quantity} 件 · ${STATUS_LABELS[purchase.status]}`));
      const link = node('a', `${MERCHANT_LABELS[purchase.merchant]} #${purchase.orderNumber}`);
      link.href = `${response.origin}/orders/${purchase.merchant}/${encodeURIComponent(purchase.orderNumber)}`;
      link.target = '_blank'; link.rel = 'noopener noreferrer';
      item.append(link, node('p', `${purchase.orderedAt.slice(0, 10)} · ${reason}`));
      list.append(item);
    }
    details.append(list);
  }
  root.append(css, details);
  return host;
}
async function scan(force = false) {
  if (busy) { rerun = true; return; }
  const products = extractPageProducts(document, location.href);
  for (const [anchor, host] of rendered) {
    if (!anchor.isConnected || !products.some((product) => product.anchor === anchor)) { host.remove(); rendered.delete(anchor); }
  }
  const signature = JSON.stringify(products.map((product) => product.candidate));
  if (!force && signature === lastSignature && products.every((product) => rendered.get(product.anchor)?.isConnected)) return;
  if (!products.length) { lastSignature = signature; return; }
  busy = true;
  try {
    const response = await chrome.runtime.sendMessage({ type: 'PRESSED_MATCH', candidates: products.map((product) => product.candidate) }) as MatchResponse;
    if (!response?.ok) return;
    // The cart may have changed while a sync was in progress. Never attach old matches to new items.
    const current = extractPageProducts(document, location.href);
    if (JSON.stringify(current.map((product) => product.candidate)) !== signature) { rerun = true; return; }
    products.forEach(({ anchor }, index) => {
      rendered.get(anchor)?.remove();
      if (!anchor.isConnected) return;
      const host = render(response.results[index] ?? [], response);
      // Avoid putting a link or block inside another link, heading, or table row.
      const enclosingLink = anchor.closest('a');
      (enclosingLink ?? anchor).after(host);
      rendered.set(anchor, host);
    });
    lastSignature = signature;
  } catch { /* Extension updates invalidate old contexts; a page refresh reconnects. */ }
  finally { busy = false; if (rerun) { rerun = false; schedule(true); } }
}
let timer: ReturnType<typeof setTimeout>;
function schedule(force = false) { clearTimeout(timer); timer = setTimeout(() => { void scan(force); }, 350); }
new MutationObserver((records) => {
  if (records.some((record) => record.type === 'characterData' || record.type === 'attributes'
    || [...record.addedNodes, ...record.removedNodes].some((child) => !(child instanceof Element && child.tagName === 'PRESSED-PURCHASE-HINT')))) schedule();
}).observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['href', 'content'] });
window.addEventListener('popstate', () => schedule(true));
document.addEventListener('change', () => schedule(true));
window.addEventListener('focus', () => schedule(true));
chrome.runtime.onMessage.addListener((message, sender) => {
  if (sender.id === chrome.runtime.id && message?.type === 'PRESSED_RECORDS_CHANGED') schedule(true);
});
// Refresh cached results after popup sync and for client-side navigation without DOM changes.
setInterval(() => { if (document.visibilityState === 'visible') schedule(true); }, 60000);
void scan();
