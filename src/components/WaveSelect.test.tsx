import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { WaveSelect } from './WaveSelect';

it('opens an anchored list, navigates by keyboard, selects and restores focus', async () => {
  const change = vi.fn();
  const user = userEvent.setup();
  render(
    <WaveSelect
      label="Theme"
      value="system"
      onChange={change}
      options={[
        { value: 'system', label: 'System' },
        { value: 'dark', label: 'Dark' },
        { value: 'light', label: 'Light' },
      ]}
    />,
  );
  const trigger = screen.getByRole('combobox', { name: 'Theme' });
  trigger.focus();
  await user.keyboard('{ArrowDown}{End}');
  expect(trigger).toHaveAttribute('aria-expanded', 'true');
  expect(screen.getByRole('option', { name: 'System' })).toHaveAttribute('aria-selected', 'true');
  expect(trigger).toHaveAttribute(
    'aria-activedescendant',
    screen.getByRole('option', { name: 'Light' }).id,
  );
  await user.keyboard('{Enter}');
  expect(change).toHaveBeenCalledWith('light');
  expect(trigger).toHaveFocus();
  expect(trigger).toHaveAttribute('aria-expanded', 'false');
});
it('dismisses with Escape and outside pointer without changing the selection', async () => {
  const change = vi.fn();
  const user = userEvent.setup();
  render(
    <>
      <WaveSelect
        label="Sort"
        value="one"
        onChange={change}
        options={[
          { value: 'one', label: 'One' },
          { value: 'two', label: 'Two' },
        ]}
      />
      <button>Outside</button>
    </>,
  );
  const trigger = screen.getByRole('combobox', { name: 'Sort' });
  await user.click(trigger);
  await user.keyboard('{Escape}');
  expect(trigger).toHaveFocus();
  expect(trigger).toHaveAttribute('aria-expanded', 'false');
  await user.click(trigger);
  await user.click(screen.getByRole('button', { name: 'Outside' }));
  expect(trigger).toHaveAttribute('aria-expanded', 'false');
  expect(change).not.toHaveBeenCalled();
});
