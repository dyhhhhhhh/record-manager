export const APP_ORIGINS = process.env.PRESSED_STORE_BUILD === '1'
  ? ['https://record-manager-three.vercel.app'] as const
  : ['https://record-manager-three.vercel.app', 'http://localhost:3000'] as const;
export type AppOrigin = typeof APP_ORIGINS[number];
export function isAppOrigin(value: unknown): value is AppOrigin {
  return (APP_ORIGINS as readonly string[]).includes(value as AppOrigin);
}
export const STATUS_LABELS = { ordered: '未发货', shipped: '已发货', received: '已收到', pending_import: '待导入' };
