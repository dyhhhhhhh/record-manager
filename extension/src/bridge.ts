// Runs only on the two configured Pressed origins, in Chrome's isolated world.
// No window.postMessage / page-event bridge: shopping pages cannot request the library.
chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (sender.id !== chrome.runtime.id || message?.type !== 'PRESSED_FETCH_LIBRARY') return;
  fetch('/api/extension/library', { credentials: 'same-origin', cache: 'no-store', signal: AbortSignal.timeout(15000) })
    .then(async (response) => {
      if (response.redirected || response.status === 401 || response.status === 403) throw new Error('请先在订单簿中登录，再同步。');
      if (!response.ok) throw new Error(response.status === 404 ? '订单簿尚未部署插件接口。请先部署本次更新。' : '订单簿暂时无法读取，请稍后重试。');
      if (!response.headers.get('content-type')?.includes('application/json')) throw new Error('请先在订单簿中登录，再同步。');
      respond({ ok: true, snapshot: await response.json() });
    }).catch((error: Error) => respond({ ok: false, error: error.message }));
  return true;
});
