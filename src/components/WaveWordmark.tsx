import { WORD, W } from '../domain/waveWordmark';

function Pen({
  paths,
  viewBox,
  className,
}: {
  paths: string[];
  viewBox: string;
  className: string;
}) {
  return (
    <svg
      viewBox={viewBox}
      className={className}
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth={3.8}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {paths.map((d, index) => (
        <path
          key={d}
          d={d}
          pathLength={1}
          transform={
            paths.length > 1 && index > 0
              ? `translate(${index < 3 ? 1.4 : index === 3 ? 3 : 8.5} 0)`
              : undefined
          }
        />
      ))}
    </svg>
  );
}

export function WaveWordmark({
  variant = 'full',
  className,
}: {
  variant?: 'full' | 'mark';
  className?: string;
}) {
  return variant === 'mark' ? (
    <Pen
      paths={[W]}
      viewBox="1.5 4.6 37 21"
      className={className ?? 'wave-wordmark wave-wordmark-mark'}
    />
  ) : (
    <Pen
      paths={WORD}
      viewBox="1 4 96 21.2"
      className={className ?? 'wave-wordmark wave-wordmark-full'}
    />
  );
}
