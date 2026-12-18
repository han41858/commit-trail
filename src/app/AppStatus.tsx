import type { HistorySnapshot } from '../repository/history';
import type { InfoSnapshot } from '../repository/CommitInfoStore';
import type { RefreshState } from '../shared/refresh/RefreshLoop';
import { LoadingIndicator } from '../shared/ui/LoadingIndicator';
import { retryLabel } from '../shared/refresh/useRetryCountdown';
import { formatClockTime, formatNumber } from '../shared/i18n/format';
import { useI18n } from '../shared/i18n/I18nProvider';
import { formatMessage } from '../shared/i18n/messages';

export function AppStatus({
  state,
  extras,
  refreshState,
  discoverySeconds,
  refreshRetrySeconds,
  anonymous,
  onRetryDiscovery,
}: {
  state: HistorySnapshot;
  extras: InfoSnapshot;
  refreshState: RefreshState;
  discoverySeconds: number;
  refreshRetrySeconds: number;
  anonymous: boolean;
  onRetryDiscovery: () => void;
}) {
  const { language, t } = useI18n();
  const count = formatNumber(language, state.commits.length);
  const commits =
    state.commits.length === 1
      ? t('status.oneCommit', { count })
      : t('status.commits', { count });
  return (
    <footer className="graph-status" aria-live="polite">
      <span>{commits}</span>
      <LoadingIndicator
        busy={state.busy || extras.busy || refreshState.running}
      />
      {state.discoveryError && (
        <button
          className="discovery-retry"
          title={
            state.discoveryErrorMessage
              ? formatMessage(language, state.discoveryErrorMessage)
              : state.discoveryError
          }
          aria-label={t('status.retryDiscovery')}
          disabled={state.busy || !!state.error || discoverySeconds > 0}
          onClick={onRetryDiscovery}
        >
          {discoverySeconds
            ? retryLabel(discoverySeconds, language)
            : t('status.retryBranches')}
        </button>
      )}
      {state.meta &&
        !refreshState.running &&
        (refreshRetrySeconds > 0 ||
          !!refreshState.error ||
          refreshState.lastCompletedAt !== null) && (
          <span
            className="refresh-status"
            role="status"
            title={
              refreshState.error
                ? formatMessage(language, refreshState.error)
                : undefined
            }
          >
            {refreshRetrySeconds
              ? anonymous
                ? t('status.rateLimitToken')
                : retryLabel(refreshRetrySeconds, language, 'seconds')
              : refreshState.error
                ? t('refresh.failed')
                : refreshState.lastCompletedAt !== null
                  ? t('status.updated', {
                      time: formatClockTime(
                        language,
                        refreshState.lastCompletedAt,
                      ),
                    })
                  : ''}
          </span>
        )}
      {Object.keys(extras.errors).length > 0 && (
        <span
          className="metadata-error"
          title={Object.values(extras.errors)
            .map((error) => formatMessage(language, error))
            .join(' · ')}
        >
          {t('status.metadataUnavailable')}
        </span>
      )}
    </footer>
  );
}
