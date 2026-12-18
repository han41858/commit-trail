import { useCallback, useSyncExternalStore } from 'react';
import { requestActivity } from '../github/requestActivity';
import { formatNumber } from '../i18n/format';
import { useI18n } from '../i18n/I18nProvider';

export function LoadingIndicator({
  busy,
  repository,
  label,
}: {
  busy: boolean;
  repository?: string;
  label?: string;
}) {
  const { language, t } = useI18n();
  const snapshot = useCallback(
    () => requestActivity.getSnapshot(repository),
    [repository],
  );
  const active = useSyncExternalStore(requestActivity.subscribe, snapshot);
  if (!busy && !active) return null;
  const speed = active > 8 ? 'fast' : active > 4 ? 'medium' : 'slow';
  const loadingLabel = label ?? t('ui.loadingHistory');
  const count = formatNumber(language, active);
  const accessibleLabel =
    active === 1
      ? t('ui.oneActiveRequest', { label: loadingLabel, count })
      : active > 1
        ? t('ui.activeRequests', { label: loadingLabel, count })
        : loadingLabel;
  return (
    <span
      className="history-loading"
      role="status"
      aria-label={accessibleLabel}
      aria-live="off"
    >
      <span className="loading-spinner" data-speed={speed} aria-hidden="true" />
      {active > 0 && (
        <span className="request-count" aria-hidden="true">
          {t('ui.requestCount', { count })}
        </span>
      )}
    </span>
  );
}
