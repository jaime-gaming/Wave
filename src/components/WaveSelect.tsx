import { useEffect, useId, useRef, useState, type ReactNode, type RefObject } from 'react';
import { AnimatePresence, motion, useIsPresent } from 'motion/react';
import { Check, ChevronDown } from './Glyphs';
import { useWaveMotion } from '../ui/motion';

type Option = { value: string; label: string };

function SelectPopup({
  list,
  id,
  label,
  animated,
  children,
}: {
  list: RefObject<HTMLDivElement | null>;
  id: string;
  label: string;
  animated: boolean;
  children: ReactNode;
}) {
  const present = useIsPresent();
  return (
    <motion.div
      ref={list}
      id={id}
      role="listbox"
      aria-label={label}
      inert={!present}
      aria-hidden={!present}
      className="wave-select-menu"
      initial={animated ? { opacity: 0, scaleX: 0.84, scaleY: 0.25 } : false}
      animate={{ opacity: 1, scaleX: 1, scaleY: 1 }}
      exit={animated ? { opacity: 0, scaleX: 0.84, scaleY: 0.25 } : { opacity: 0 }}
      transition={animated ? { duration: 0.3, ease: [0.22, 1, 0.36, 1] } : { duration: 0 }}
    >
      {children}
    </motion.div>
  );
}

/** A button-anchored listbox with the same expanding motion as Add music. */
export function WaveSelect({
  label,
  value,
  options,
  onChange,
  className = '',
}: {
  label: string;
  value: string;
  options: Option[];
  onChange: (value: string) => void;
  className?: string;
}) {
  const animation = useWaveMotion();
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const id = useId();
  const [open, setOpen] = useState(false);
  const [up, setUp] = useState(false);
  const [active, setActive] = useState(0);
  const selected = Math.max(
    0,
    options.findIndex((option) => option.value === value),
  );
  const openMenu = () => {
    const rect = trigger.current?.getBoundingClientRect();
    if (rect)
      setUp(
        window.innerHeight - rect.bottom < Math.min(260, options.length * 44 + 16) &&
          rect.top > window.innerHeight - rect.bottom,
      );
    setActive(selected);
    setOpen(true);
  };
  const choose = (index: number) => {
    const option = options[index];
    if (option) onChange(option.value);
    setOpen(false);
    trigger.current?.focus({ preventScroll: true });
  };
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (event.target instanceof Node && !root.current?.contains(event.target)) setOpen(false);
    };
    const openedAt = performance.now();
    const scroll = (event: Event) => {
      // Browsers may finish an automatic scroll-to-trigger after the click.
      if (performance.now() - openedAt < 400) return;
      const target = event.target;
      if (target instanceof Node && list.current?.contains(target)) return;
      // Ignore unrelated scrollers (such as the animated category strip).
      if (target instanceof Element && !target.contains(root.current)) return;
      setOpen(false);
    };
    const resize = () => setOpen(false);
    document.addEventListener('pointerdown', outside);
    window.addEventListener('scroll', scroll, true);
    window.addEventListener('resize', resize);
    return () => {
      document.removeEventListener('pointerdown', outside);
      window.removeEventListener('scroll', scroll, true);
      window.removeEventListener('resize', resize);
    };
  }, [open]);
  useEffect(() => {
    if (!open || !list.current) return;
    const menu = list.current;
    const option = menu.querySelector<HTMLElement>(`[data-option-index="${active}"]`);
    if (!option) return;
    const top = option.offsetTop,
      bottom = top + option.offsetHeight;
    if (top < menu.scrollTop) menu.scrollTop = top;
    else if (bottom > menu.scrollTop + menu.clientHeight)
      menu.scrollTop = bottom - menu.clientHeight;
  }, [open, active]);
  return (
    <div
      ref={root}
      className={`wave-select ${className}${open ? ' is-open' : ''}${up ? ' opens-up' : ''}`}
    >
      <button
        ref={trigger}
        type="button"
        role="combobox"
        aria-label={label}
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-haspopup="listbox"
        aria-activedescendant={open ? `${id}-option-${active}` : undefined}
        className="wave-select-trigger"
        onClick={() => (open ? setOpen(false) : openMenu())}
        onKeyDown={(event) => {
          if (event.key === 'Escape' && open) {
            event.preventDefault();
            event.stopPropagation();
            setOpen(false);
            return;
          }
          if (event.key === 'Tab') {
            setOpen(false);
            return;
          }
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            if (!open) openMenu();
            else
              setActive((index) =>
                Math.max(
                  0,
                  Math.min(options.length - 1, index + (event.key === 'ArrowDown' ? 1 : -1)),
                ),
              );
          } else if (open && (event.key === 'Home' || event.key === 'End')) {
            event.preventDefault();
            setActive(event.key === 'Home' ? 0 : options.length - 1);
          } else if (open && (event.key === 'Enter' || event.key === ' ')) {
            event.preventDefault();
            choose(active);
          }
        }}
      >
        <span>{options[selected]?.label ?? value}</span>
        <ChevronDown size={16} />
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <SelectPopup list={list} id={id} label={label} animated={animation.enabled}>
            {options.map((option, index) => (
              <button
                key={option.value}
                id={`${id}-option-${index}`}
                type="button"
                role="option"
                data-option-index={index}
                aria-selected={option.value === value}
                className={index === active ? 'is-active' : ''}
                tabIndex={-1}
                onPointerMove={() => setActive(index)}
                onClick={() => choose(index)}
              >
                <span>{option.label}</span>
                {option.value === value && <Check size={16} />}
              </button>
            ))}
          </SelectPopup>
        )}
      </AnimatePresence>
    </div>
  );
}
