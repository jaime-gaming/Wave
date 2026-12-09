import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { useWaveMotion } from '../ui/motion';
import { useT } from '../i18n';
import { WaveWordmark } from './WaveWordmark';

export function StartupAnimation({
  loading,
  onFinished,
  welcoming = false,
}: {
  loading: boolean;
  welcoming?: boolean;
  onFinished?: () => void;
}) {
  const t = useT();
  const animation = useWaveMotion();
  const [minimumElapsed, setMinimumElapsed] = useState(false);
  const [complete, setComplete] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setMinimumElapsed(true), animation.enabled ? 750 : 0);
    return () => clearTimeout(timer);
  }, [animation.enabled]);
  useEffect(() => {
    if (loading || !minimumElapsed) return;
    const timer = setTimeout(() => setComplete(true), animation.enabled ? 420 : 0);
    return () => clearTimeout(timer);
  }, [loading, minimumElapsed, animation.enabled]);
  return (
    <AnimatePresence onExitComplete={onFinished}>
      {(loading || !complete) && (
        <motion.div
          className={`boot-screen${welcoming ? ' boot-screen--welcome' : ''}`}
          role="progressbar"
          aria-label={t('Loading Wave')}
          initial={{ opacity: 1 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={
            animation.enabled ? { duration: 0.28, ease: [0.4, 0, 1, 1] } : animation.effects
          }
        >
          <motion.div
            className="boot-wordmark"
            data-ready={!loading && minimumElapsed}
            initial={animation.enabled ? { opacity: 0 } : false}
            animate={{ opacity: 1 }}
            transition={animation.enabled ? { duration: 0.24, ease: 'linear' } : { duration: 0 }}
          >
            <WaveWordmark variant="full" />
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
