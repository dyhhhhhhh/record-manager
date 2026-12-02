import { APP_ORIGINS } from './config';
const originSelect = document.querySelector<HTMLSelectElement>('#origin')!;
const status = document.querySelector<HTMLElement>('#status')!;
const mailTime = document.querySelector<HTMLElement>('#mail-time')!;
const error = document.querySelector<HTMLElement>('#error')!;
const buttons = [...document.querySelectorAll<HTMLButtonElement>('button')];
async function request(type: string, extra = {}) {
  const result = await chrome.runtime.sendMessage({ type, ...extra });
  if (!result?.ok) throw new Error(result?.error ?? '插件暂时无法响应，请重新打开。');
  return result;
}
function displayError(message: string) { error.textContent = message; error.hidden = !message; }
async function load() {
  const data = await request('PRESSED_STATUS');
  originSelect.value = data.origin;
  status.textContent = data.snapshot ? `${data.snapshot.count} 条有效商品记录 · ${new Date(data.snapshot.generatedAt).toLocaleString('zh-CN')} 更新` : '尚未同步。请先打开并登录订单簿。';
  mailTime.textContent = data.snapshot?.mailSyncedAt ? `邮箱上次扫描：${new Date(data.snapshot.mailSyncedAt).toLocaleString('zh-CN')}` : '';
  displayError(data.error ?? '');
}
async function action(work: () => Promise<unknown>) {
  buttons.forEach((button) => { button.disabled = true; }); originSelect.disabled = true;
  displayError('');
  try { await work(); await load(); }
  catch (caught) { displayError(caught instanceof Error ? caught.message : '操作失败，请重试。'); }
  finally { buttons.forEach((button) => { button.disabled = false; }); originSelect.disabled = false; }
}
document.querySelector('#sync')!.addEventListener('click', () => { void action(async () => {
  status.textContent = '正在从订单簿同步…';
  try { await request('PRESSED_SYNC'); } finally { await load(); }
}); });
document.querySelector('#open')!.addEventListener('click', () => {
  const origin = APP_ORIGINS.find((value) => value === originSelect.value) ?? APP_ORIGINS[0];
  void chrome.tabs.create({ url: `${origin}/orders` });
});
document.querySelector('#clear')!.addEventListener('click', () => { void action(() => request('PRESSED_CLEAR')); });
originSelect.addEventListener('change', () => { void action(() => request('PRESSED_ORIGIN', { origin: originSelect.value })); });
void load().catch((caught: Error) => displayError(caught.message));
