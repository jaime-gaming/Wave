import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { ThumbsUp, ThumbsDown, X } from './Glyphs';
import { useT } from '../i18n';
import { motion } from 'motion/react';
import { useWaveMotion } from '../ui/motion';
import { FEEDBACK_KEY, feedbackEligible, type RecordState } from '../ui/localFeedback';

const DAY = 86_400_000;
const FEATURES = new Set([
  'Home',
  'Search',
  'Library',
  'Remix',
  'Settings',
  'Now playing',
  'Playlist import',
  'Mix',
]);
function read(now: number): RecordState {
  try {
    const value = JSON.parse(localStorage.getItem(FEEDBACK_KEY) ?? 'null');
    if (
      value &&
      Number.isFinite(value.firstSeen) &&
      Number.isFinite(value.nextAt) &&
      Number.isFinite(value.uses) &&
      Array.isArray(value.ratings)
    )
      return value;
  } catch {}
  return { firstSeen: now, nextAt: now + 3 * DAY, uses: 0, ratings: [] };
}
function write(value: RecordState): boolean {
  try {
    localStorage.setItem(FEEDBACK_KEY, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function LocalFeedback({ onDisabled }: { onDisabled?: () => void } = {}) {
  const t = useT();
  const animation = useWaveMotion();
  const [thanks, setThanks] = useState(false);
  const [feature, setFeature] = useState<string | null>(null);
  const [topDialog, setTopDialog] = useState<HTMLDialogElement | null>(null);
  useEffect(() => {
    if (!write(read(Date.now()))) return;
    let considered = false;
    const used = (event: Event) => {
      const name = (event as CustomEvent<unknown>).detail;
      if (typeof name !== 'string' || !FEATURES.has(name)) return;
      const now = Date.now(),
        record = read(now);
      record.uses = Math.min(1000, record.uses + 1);
      write(record);
      if (
        considered ||
        document.hidden ||
        record.disabled ||
        now < record.nextAt ||
        now - record.firstSeen < 3 * DAY ||
        record.uses < 6
      )
        return;
      considered = true;
      if (!feedbackEligible(record, now, Math.random())) return;
      record.nextAt = now + 21 * DAY;
      if (write(record)) setFeature(name);
    };
    window.addEventListener('wave:feature-used', used);
    return () => window.removeEventListener('wave:feature-used', used);
  }, []);
  useEffect(() => {
    if (!feature) return;
    const update = () =>
      setTopDialog(
        [...document.querySelectorAll<HTMLDialogElement>('dialog[open]:not([inert])')].at(-1) ??
          null,
      );
    update();
    const observer = new MutationObserver(update);
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['open', 'inert'],
    });
    return () => observer.disconnect();
  }, [feature]);
  if (!feature) return null;
  const rate = (helpful: boolean) => {
    const record = read(Date.now());
    record.ratings = [...record.ratings, { feature, helpful, at: Date.now() }].slice(-10);
    if (write(record)) setThanks(true);
  };
  const disable = () => {
    const record = read(Date.now());
    record.disabled = true;
    write(record);
    setFeature(null);
    onDisabled?.();
  };
  const card = (
    <motion.aside
      initial={animation.enabled ? { opacity: 0, y: 10 } : false}
      animate={{ opacity: 1, y: 0 }}
      transition={animation.effects}
      className="local-feedback"
      aria-label={t('A moment for your opinion')}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.stopPropagation();
          setFeature(null);
        }
      }}
    >
      {thanks ? (
        <>
          <h3>{t('Thank you for your feedback')}</h3>
          <p>{t('Your answer is saved on this device only; it is not sent to Wave.')}</p>
          <button
            type="button"
            className="text-button"
            onClick={() => {
              setFeature(null);
              setThanks(false);
            }}
          >
            {t('Done')}
          </button>
        </>
      ) : (
        <>
          <h3>{t('What do you think of {feature}?', { feature: t(feature) })}</h3>
          <p>{t('Your answer stays on this device and is not sent to Wave.')}</p>
          <div className="feedback-actions">
            <button
              type="button"
              className="feedback-choice"
              aria-label={t('I like it')}
              onClick={() => rate(true)}
            >
              <ThumbsUp size={20} />
            </button>
            <button
              type="button"
              className="feedback-choice"
              aria-label={t('It could be better')}
              onClick={() => rate(false)}
            >
              <ThumbsDown size={20} />
            </button>
            <button
              type="button"
              className="icon-button feedback-close"
              aria-label={t('Close')}
              onClick={() => setFeature(null)}
            >
              <X size={18} />
            </button>
          </div>
          <button type="button" className="text-button" onClick={disable}>
            {t('Do not ask again')}
          </button>
        </>
      )}
    </motion.aside>
  );
  return topDialog ? createPortal(card, topDialog) : card;
}
