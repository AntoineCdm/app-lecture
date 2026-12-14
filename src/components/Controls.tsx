import type { ReactNode } from 'react';
import { Icon } from './Icon';
import type { Status } from '../db';

/** Étoiles de 1 à 5 ; toucher la note actuelle la retire. */
export function Stars({ value, onChange, size = 26 }: { value: number; onChange?: (n: number) => void; size?: number }) {
  return (
    <div className={'stars' + (onChange ? '' : ' readonly')} role={onChange ? 'radiogroup' : undefined} aria-label="Note">
      {[1, 2, 3, 4, 5].map((n) =>
        onChange ? (
          <button
            key={n}
            type="button"
            className={n <= value ? 'on' : ''}
            aria-label={`${n} étoile${n > 1 ? 's' : ''}`}
            aria-pressed={n <= value}
            onClick={() => onChange(n === value ? 0 : n)}
          >
            <Icon name="star" size={size} filled={n <= value} />
          </button>
        ) : (
          <span key={n} className={n <= value ? 'on' : ''}>
            <Icon name="star" size={size} filled={n <= value} />
          </span>
        ),
      )}
    </div>
  );
}

/** Petites étoiles en lecture seule pour les listes (rien si non noté). */
export function MiniStars({ value }: { value: number }) {
  if (!value) return null;
  return (
    <span className="mini-stars" aria-label={`${value} sur 5`}>
      {'★'.repeat(value)}
    </span>
  );
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: { value: T; label: ReactNode }[];
  onChange: (v: T) => void;
}) {
  return (
    <div className="segmented" role="tablist">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="tab"
          aria-selected={o.value === value}
          className={o.value === value ? 'active' : ''}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export const STATUS_LABEL: Record<Status, string> = {
  inbox: 'À découvrir',
  kept: 'Gardé',
  discarded: 'Viré',
};

/** Curseur avec boutons − / + (le pas de 0,05 est difficile à viser au doigt). */
export function Stepper({
  label,
  value,
  min,
  max,
  step,
  format,
  onChange,
  compact = false,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  format: (n: number) => string;
  onChange: (n: number) => void;
  compact?: boolean;
}) {
  const decimals = step < 1 ? Math.max(0, -Math.floor(Math.log10(step) + 1e-9)) : 0;
  const clamp = (n: number) => Number(Math.min(max, Math.max(min, Math.round(n / step) * step)).toFixed(decimals));
  return (
    <div className={'stepper' + (compact ? ' compact' : '')}>
      {!compact && (
        <div className="stepper-head">
          <span>{label}</span>
          <strong>{format(value)}</strong>
        </div>
      )}
      <div className="stepper-row">
        <button type="button" className="round" aria-label={`${label} : diminuer`} onClick={() => onChange(clamp(value - step))} disabled={value <= min}>
          <Icon name="minus" size={18} />
        </button>
        {compact ? (
          <strong className="stepper-value" aria-label={label}>
            {format(value)}
          </strong>
        ) : (
          <input
            type="range"
            min={min}
            max={max}
            step={step}
            value={value}
            aria-label={label}
            onChange={(e) => onChange(clamp(Number(e.target.value)))}
          />
        )}
        <button type="button" className="round" aria-label={`${label} : augmenter`} onClick={() => onChange(clamp(value + step))} disabled={value >= max}>
          <Icon name="plus" size={18} />
        </button>
      </div>
    </div>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <div className="empty-mark">❦</div>
      <h2>{title}</h2>
      {children}
    </div>
  );
}
