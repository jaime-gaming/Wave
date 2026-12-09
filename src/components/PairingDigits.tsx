import { useRef } from 'react';
import { useT } from '../i18n';

export function PairingDigits({
  value,
  onChange,
  disabled,
}: {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}) {
  const t = useT();
  const refs = useRef<Array<HTMLInputElement | null>>([]);
  // Keep empty slots so editing a digit in the middle does not shift its neighbours.
  const slots = Array.from({ length: 6 }, (_, i) => value[i] ?? ' ');
  const update = (index: number, raw: string) => {
    const digits = raw.replace(/\D/gu, '').slice(0, 6);
    if (!digits) return;
    const next = [...slots];
    const start = digits.length === 6 ? 0 : index;
    for (let i = 0; i < digits.length && start + i < 6; i++) next[start + i] = digits[i];
    onChange(next.join(''));
    refs.current[Math.min(5, start + digits.length)]?.focus();
  };
  return (
    <div className="pairing-digits" role="group" aria-label={t('Six-digit connection code')}>
      {slots.map((digit, index) => (
        <input
          key={index}
          ref={(node) => {
            refs.current[index] = node;
          }}
          type="text"
          inputMode="numeric"
          pattern="[0-9]*"
          autoComplete={index === 0 ? 'one-time-code' : 'off'}
          aria-label={t('Digit {number} of 6', { number: index + 1 })}
          value={digit === ' ' ? '' : digit}
          disabled={disabled}
          onFocus={(event) => event.currentTarget.select()}
          onChange={(event) => {
            const raw = event.target.value;
            if (!raw) {
              const next = [...slots];
              next[index] = ' ';
              onChange(next.join(''));
              return;
            }
            update(index, raw);
          }}
          onPaste={(event) => {
            event.preventDefault();
            update(index, event.clipboardData.getData('text'));
          }}
          onKeyDown={(event) => {
            if (event.key === 'ArrowLeft' && index > 0) {
              event.preventDefault();
              refs.current[index - 1]?.focus();
            }
            if (event.key === 'ArrowRight' && index < 5) {
              event.preventDefault();
              refs.current[index + 1]?.focus();
            }
            if (event.key === 'Backspace' && digit === ' ' && index > 0) {
              event.preventDefault();
              const next = [...slots];
              next[index - 1] = ' ';
              onChange(next.join(''));
              refs.current[index - 1]?.focus();
            }
          }}
        />
      ))}
    </div>
  );
}
