import { z } from 'zod';
import { merchantForUrl } from '../../src/features/purchase-check/identity';
import { matchPurchases } from '../../src/features/purchase-check/match';
import { purchaseSnapshotSchema, type PurchaseSnapshot } from '../../src/features/purchase-check/schema';
import { APP_ORIGINS, isAppOrigin, type AppOrigin } from './config';

// Shopping content scripts only receive matches, never the full local library.
const storageReady = chrome.storage.local.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' });
const candidatesSchema = z.array(z.object({
  url: z.string().max(4000), title: z.string().max(2000), artist: z.string().max(1000).optional(), barcode: z.string().max(30).optional()
})).max(100);
let syncing: Promise<PurchaseSnapshot> | null = null;
async function notifyPages() {
  const tabs = await chrome.tabs.query({});
  await Promise.all(tabs.filter((tab) => tab.id !== undefined).map((tab) =>
    chrome.tabs.sendMessage(tab.id!, { type: 'PRESSED_RECORDS_CHANGED' }).catch(() => undefined)));
}
async function refresh(origin: AppOrigin) {
  if (syncing) return syncing;
  syncing = (async () => {
    const tabs = await chrome.tabs.query({ url: `${origin}/*` });
    const tab = tabs.find((entry) => entry.id !== undefined);
    if (!tab?.id) throw new Error('请打开并登录订单簿，再点击同步。');
    let response;
    try { response = await chrome.tabs.sendMessage(tab.id, { type: 'PRESSED_FETCH_LIBRARY' }); }
    catch { throw new Error('请刷新订单簿标签页，再点击同步。'); }
    if (!response?.ok) throw new Error(response?.error ?? '同步失败，请重试。');
    const snapshot = purchaseSnapshotSchema.parse(response.snapshot);
    await chrome.storage.local.set({ snapshot, lastSyncError: null });
    void notifyPages();
    return snapshot;
  })().finally(() => { syncing = null; });
  return syncing;
}

async function handle(message: { type?: string; candidates?: unknown; origin?: unknown }, sender: chrome.runtime.MessageSender) {
  await storageReady;
  if (sender.id !== chrome.runtime.id) throw new Error('无效请求');
  const popup = sender.url === chrome.runtime.getURL('popup.html');
  const saved = await chrome.storage.local.get(['snapshot', 'origin', 'lastSyncError']);
  const parsedSnapshot = purchaseSnapshotSchema.safeParse(saved.snapshot);
  const storedSnapshot = parsedSnapshot.success ? parsedSnapshot.data : undefined;
  const origin: AppOrigin = isAppOrigin(saved.origin) ? saved.origin : APP_ORIGINS[0];
  if (popup) {
    if (message.type === 'PRESSED_STATUS') return { ok: true, origin, snapshot: storedSnapshot ? {
      generatedAt: storedSnapshot.generatedAt, mailSyncedAt: storedSnapshot.mailSyncedAt, count: storedSnapshot.purchases.length
    } : null, error: saved.lastSyncError };
    if (message.type === 'PRESSED_SYNC') {
      try { await refresh(origin); return { ok: true }; }
      catch (error) {
        const text = error instanceof Error ? error.message : '同步失败';
        await chrome.storage.local.set({ lastSyncError: text });
        throw new Error(text);
      }
    }
    if (message.type === 'PRESSED_ORIGIN' && isAppOrigin(message.origin)) {
      if (syncing) throw new Error('同步进行中，请稍后切换。');
      await chrome.storage.local.remove(['snapshot', 'lastSyncError']);
      await chrome.storage.local.set({ origin: message.origin });
      void notifyPages();
      return { ok: true };
    }
    if (message.type === 'PRESSED_CLEAR') {
      if (syncing) throw new Error('同步进行中，请稍后清除。');
      await chrome.storage.local.remove(['snapshot', 'lastSyncError']);
      void notifyPages();
      return { ok: true };
    }
  }
  if (message.type !== 'PRESSED_MATCH' || !sender.tab || !sender.url || !merchantForUrl(sender.url)) throw new Error('不支持的请求');
  const candidates = candidatesSchema.parse(message.candidates);
  if (candidates.some((candidate) => new URL(candidate.url).origin !== new URL(sender.url!).origin)) throw new Error('商品不属于当前网站');
  let snapshot = storedSnapshot;
  // Refresh opportunistically while the user's already-open order book is available.
  if (snapshot && Date.now() - Date.parse(snapshot.generatedAt) > 5 * 60 * 1000) {
    try { snapshot = await refresh(origin); }
    catch { /* Offline matching is allowed, with the original timestamp always shown. */ }
  }
  return { ok: true, origin, generatedAt: snapshot?.generatedAt ?? null, mailSyncedAt: snapshot?.mailSyncedAt ?? null,
    results: candidates.map((candidate) => snapshot ? matchPurchases(candidate, snapshot.purchases).slice(0, 8) : []) };
}
chrome.runtime.onMessage.addListener((message, sender, respond) => {
  handle(message, sender).then(respond).catch((error: Error) => respond({ ok: false, error: error.message }));
  return true;
});
