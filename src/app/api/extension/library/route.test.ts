import { beforeEach, describe, expect, it, vi } from 'vitest';
const { requireOwner, client, responses } = vi.hoisted(() => ({
  requireOwner: vi.fn(), client: { from: vi.fn() }, responses: {} as Record<string, { data: unknown[] | null; error: unknown }>
}));
vi.mock('@/features/auth/require-owner', () => ({ requireOwner }));
vi.mock('@/lib/supabase/server', () => ({ createSupabaseServerClient: async () => client }));
import { GET } from './route';
import { readAllRows } from '@/features/purchase-check/read-all';
describe('extension library API', () => {
  beforeEach(() => {
    requireOwner.mockReset().mockResolvedValue({ id: 'owner' });
    for (const table of ['orders', 'order_items', 'mail_events', 'mail_sync_state']) responses[table] = { data: [], error: null };
    client.from.mockReset().mockImplementation((table) => {
      const builder: Record<string, unknown> = {};
      for (const method of ['select', 'eq', 'order']) builder[method] = vi.fn(() => builder);
      for (const method of ['range', 'limit']) builder[method] = vi.fn(async () => responses[table]);
      return builder;
    });
  });
  it('does not read data without an authenticated owner', async () => {
    requireOwner.mockRejectedValue(new Error('redirect /login'));
    await expect(GET()).rejects.toThrow('redirect /login');
    expect(client.from).not.toHaveBeenCalled();
  });
  it('returns a private non-cacheable snapshot without CORS access', async () => {
    const response = await GET();
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toContain('no-store');
    expect(response.headers.get('access-control-allow-origin')).toBeNull();
    expect(await response.json()).toMatchObject({ version: 1, purchases: [] });
  });
  it('fails closed if any table read fails rather than exporting partial purchases', async () => {
    responses.order_items = { data: null, error: { message: 'secret database detail' } };
    const response = await GET();
    expect(response.status).toBe(503);
    expect(await response.text()).not.toContain('secret');
  });
  it('reads beyond the default 1000-row database limit', async () => {
    const read = vi.fn(async (from: number) => ({ data: Array.from({ length: from < 1000 ? 500 : 12 }, (_, i) => from + i), error: null }));
    const result = await readAllRows(read);
    expect(result).toHaveLength(1012);
    expect(result.at(-1)).toBe(1011);
    expect(read).toHaveBeenNthCalledWith(3, 1000, 1499);
  });
});
