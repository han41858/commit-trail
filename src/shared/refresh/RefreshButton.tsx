import { useLayoutEffect, useState } from 'react';
import { useI18n } from '../i18n/I18nProvider';
import './RefreshButton.css';
import { watchRefreshProgress } from './refreshProgress';

type Props = {
  nextAt: number;
  interval: number;
  sweeping: boolean;
  disabled: boolean;
  onRefresh: () => void;
};
export function RefreshFill({
  nextAt,
  interval,
  sweeping,
  variant = 'sweep',
}: Pick<Props, 'nextAt' | 'interval' | 'sweeping'> & {
  variant?: 'sweep' | 'rise';
}) {
  const [progress, setProgress] = useState(0);
  useLayoutEffect(() => {
    if (!sweeping) return;
    return watchRefreshProgress(nextAt, interval, setProgress);
  }, [nextAt, interval, sweeping]);

  if (!sweeping || progress === 0) return null;
  return (
    <svg
      className="refresh-fill"
      viewBox="0 0 100 100"
      preserveAspectRatio="none"
      aria-hidden="true"
      focusable="false"
    >
      {variant === 'rise' ? (
        <rect y={100 - progress} width="100" height={progress} />
      ) : (
        <circle
          cx="50"
          cy="50"
          r="50"
          pathLength="100"
          transform="rotate(-90 50 50)"
          fill="none"
          strokeWidth="100"
          strokeDasharray="100"
          strokeDashoffset={100 - progress}
        />
      )}
    </svg>
  );
}
export function RefreshButton({
  nextAt,
  interval,
  sweeping,
  disabled,
  onRefresh,
}: Props) {
  const { t } = useI18n();
  const label = t('refresh.repository');
  return (
    <button
      className="refresh-button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onRefresh}
    >
      <RefreshFill nextAt={nextAt} interval={interval} sweeping={sweeping} />
      <span className="refresh-symbol" aria-hidden="true">
        ↻
      </span>
    </button>
  );
}
export function RefreshTimer({
  nextAt,
  interval,
  sweeping,
  running,
  paused,
  disabled,
  onRefresh,
}: Props & { running: boolean; paused: boolean }) {
  const { t } = useI18n();
  const label = running
    ? t('refresh.running')
    : paused
      ? t('refresh.paused')
      : t('refresh.repositories');
  return (
    <button
      type="button"
      className="refresh-button monitor-timer"
      disabled={disabled}
      onClick={onRefresh}
      aria-label={label}
      aria-busy={running}
      title={label}
    >
      <RefreshFill nextAt={nextAt} interval={interval} sweeping={sweeping} />
      <span className="refresh-symbol" aria-hidden="true">
        ↻
      </span>
    </button>
  );
}
