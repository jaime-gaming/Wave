import { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it } from 'vitest';
import { PairingDigits } from './PairingDigits';

function Example() {
  const [value, setValue] = useState('      ');
  return (
    <>
      <PairingDigits value={value} onChange={setValue} />
      <output>{value}</output>
    </>
  );
}
it('allows typing, moving, deleting, and pasting a spaced code from any box', async () => {
  const user = userEvent.setup();
  render(<Example />);
  const fields = screen.getAllByRole('textbox');
  await user.click(fields[0]);
  await user.keyboard('123456');
  expect(fields.map((field) => (field as HTMLInputElement).value).join('')).toBe('123456');
  await user.keyboard('{ArrowLeft}{Backspace}');
  expect(fields[4]).toHaveValue('');
  fireEvent.paste(fields[4], { clipboardData: { getData: () => '012 345' } });
  expect(fields.map((field) => (field as HTMLInputElement).value).join('')).toBe('012345');
});
