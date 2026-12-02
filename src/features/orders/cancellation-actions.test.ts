import { beforeEach, describe, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ rpc: vi.fn(), owner: vi.fn(), revalidate: vi.fn() }));
vi.mock('@/features/auth/require-owner', () => ({ requireOwner: mocks.owner }));
vi.mock('@/lib/supabase/server', () => ({ createSupabaseServerClient: async () => ({ rpc: mocks.rpc }) }));
vi.mock('next/cache', () => ({ revalidatePath: mocks.revalidate }));
vi.mock('next/navigation', () => ({ redirect: (url: string) => { throw new Error(url); } }));
import { confirmMailCancellationAction, ignoreMailCancellationAction } from './cancellation-actions';
const item = '00000000-0000-4000-8000-000000000031';
const form = () => { const data = new FormData(); data.set('mode', 'items'); data.set('reviewed', 'on'); data.set('effectiveTotal', '110.00'); data.append('itemId', item); return data; };
beforeEach(() => { vi.clearAllMocks(); mocks.owner.mockResolvedValue({ id: 'owner' }); mocks.rpc.mockResolvedValue({ error: null }); });
describe('reviewed cancellation actions', () => {
  it('saves item selection and final total in one RPC, then refreshes order views', async () => {
    await confirmMailCancellationAction('event', 'order', 'hmv', '123', form());
    expect(mocks.rpc).toHaveBeenCalledWith('resolve_cancellation_event', { p_event_id: 'event', p_order_id: 'order', p_mode: 'items', p_item_ids: [item], p_effective_total: '110.00' });
    expect(mocks.revalidate).toHaveBeenCalledWith('/orders/hmv/123');
  });
  it('rejects missing review, absent amount, and no selected items before mutation', async () => {
    for (const key of ['reviewed', 'effectiveTotal', 'itemId']) {
      const data = form(); data.delete(key);
      await expect(confirmMailCancellationAction('event', 'order', 'hmv', '123', data)).rejects.toThrow('error=');
    }
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it('cannot operate without owner authentication', async () => {
    mocks.owner.mockRejectedValue(new Error('login required'));
    await expect(confirmMailCancellationAction('event', 'order', 'hmv', '123', form())).rejects.toThrow('login');
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it('ignores an event without supplying a target order or guessed amount', async () => {
    await ignoreMailCancellationAction('event', 'hmv', '123');
    expect(mocks.rpc).toHaveBeenCalledWith('resolve_cancellation_event', { p_event_id: 'event', p_order_id: null, p_mode: 'ignore', p_item_ids: [], p_effective_total: null });
  });
});
