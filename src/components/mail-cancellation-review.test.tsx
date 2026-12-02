import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MailCancellationReview } from './mail-cancellation-review';
afterEach(cleanup);
describe('cancellation review form', () => {
  it('preselects suggested rows but requires the user to enter a final amount and review', () => {
    render(<MailCancellationReview action={vi.fn()} currency="JPY" currentTotal="210" selectedIds={['one']} items={[
      { id: 'one', title: 'First', artist: 'Artist', quantity: 1 }, { id: 'two', title: 'Second', artist: 'Artist', quantity: 2 }
    ]} />);
    expect(screen.getByRole('checkbox', { name: /First/ })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: /Second/ })).not.toBeChecked();
    expect(screen.getByLabelText(/取消后的订单实付/)).toHaveValue('');
    expect(screen.getByLabelText(/我已核对/)).toBeRequired();
    fireEvent.click(screen.getByLabelText('整笔订单'));
    expect(screen.queryByRole('checkbox', { name: /First/ })).not.toBeInTheDocument();
    expect(screen.getByText(/整笔订单将标为已取消/)).toBeInTheDocument();
  });
});
