import { formatMessage } from '../shared/i18n/messages';
import {
  memo,
  useCallback,
  useEffect,
  useRef,
  useSyncExternalStore,
} from 'react';
import type { Commit } from '../shared/model';
import type { HistorySnapshot } from '../repository/history';
import type { InfoSnapshot } from '../repository/CommitInfoStore';
import { Graph } from '../graph/Graph';
import { CommitDetails } from '../graph/CommitDetails';
import type { MonitorEntry, MonitorSession } from './MonitorSession';
import { useMonitorDetailsPosition } from './useMonitorDetailsPosition';
import { LoadingIndicator } from '../shared/ui/LoadingIndicator';
import { useI18n } from '../shared/i18n/I18nProvider';
import { formatNumber } from '../shared/i18n/format';

export function MonitorEmpty({ state }: { state: HistorySnapshot }) {
  const { t } = useI18n();
  const label = t(
    state.busy
      ? 'ui.loading'
      : state.error
        ? 'app.repositoryUnavailable'
        : 'app.noCommits',
  );
  return (
    <div className="monitor-empty" role="status" title={label}>
      {label}
    </div>
  );
}

export function MonitorStatus({
  state,
  extras,
  refreshing,
  limited,
  anonymous,
}: {
  state: HistorySnapshot;
  extras: InfoSnapshot;
  refreshing: boolean;
  limited: boolean;
  anonymous: boolean;
}) {
  const { language, t } = useI18n();
  const count = formatNumber(language, state.commits.length);
  const commits = t(
    state.commits.length === 1 ? 'status.oneCommit' : 'status.commits',
    { count },
  );
  const metadataError = Object.values(extras.errors)
    .map((error) => formatMessage(language, error))
    .join(' · ');
  const error = state.error
    ? t('app.repositoryError', {
        detail: state.errorMessage
          ? formatMessage(language, state.errorMessage)
          : state.error,
      })
    : state.refreshError
      ? t('refresh.failureDetail', {
          detail: state.refreshErrorMessage
            ? formatMessage(language, state.refreshErrorMessage)
            : state.refreshError,
        })
      : state.discoveryError
        ? t('monitor.discoveryFailed', {
            detail: state.discoveryErrorMessage
              ? formatMessage(language, state.discoveryErrorMessage)
              : state.discoveryError,
          })
        : metadataError
          ? t('monitor.metadataFailed', { detail: metadataError })
          : '';
  return (
    <div className="monitor-status">
      <span className="monitor-commit-count" title={commits}>
        {commits}
      </span>
      <LoadingIndicator
        busy={state.busy || extras.busy || refreshing}
        repository={state.repo}
        label={t('monitor.loadingRepository')}
      />
      {limited ? (
        <p role="status">
          {t(anonymous ? 'monitor.rateLimitToken' : 'monitor.rateLimitWaiting')}
        </p>
      ) : error ? (
        <p role="alert">{error}</p>
      ) : null}
    </div>
  );
}
export const MonitorPane = memo(function MonitorPane({
  entry,
  order,
  theme,
  session,
  refreshing,
  limited,
  anonymous,
  selected,
  onSelect,
  onClose,
}: {
  entry: MonitorEntry;
  order: number;
  theme: string;
  session: MonitorSession;
  refreshing: boolean;
  limited: boolean;
  anonymous: boolean;
  selected: Commit | null;
  onSelect: (repository: string, commit: Commit) => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const state = useSyncExternalStore(
      entry.history.subscribe,
      entry.history.getSnapshot,
    ),
    extras = useSyncExternalStore(entry.info.subscribe, entry.info.getSnapshot);
  const pane = useRef<HTMLElement>(null),
    details = useRef<HTMLElement>(null);
  const detailsPosition = useMonitorDetailsPosition(
    pane,
    details,
    !!selected,
    selected?.sha || '',
    order,
  );
  const select = useCallback(
    (commit: Commit) => {
      onSelect(entry.repository, commit);
      details.current?.focus({ preventScroll: true });
    },
    [entry.repository, onSelect],
  );
  const loadMore = useCallback(
    (sources?: string[]) => {
      if (session.canRequest()) void entry.history.loadMore(sources);
    },
    [entry, session],
  );
  const watch = useCallback(
    (shas: string[]) => {
      if (!limited && session.canRequest()) entry.info.watch(shas);
    },
    [entry, session, limited, extras.repo],
  );
  useEffect(() => {
    if (extras.repo === entry.repository) {
      if (selected && !limited) void entry.info.inspect(selected.sha);
      else if (!selected) entry.info.clearSelection();
    }
  }, [entry, selected?.sha, extras.repo, limited]);
  return (
    <section
      className="monitor-column"
      ref={pane}
      style={{ order }}
      aria-label={t('app.repository', { repository: entry.repository })}
    >
      {state.commits.length > 0 ? (
        <Graph
          theme={theme}
          repository={entry.repository}
          containerResponsive
          columnOrder={order}
          commits={state.commits}
          branches={state.branches}
          branch={state.base}
          reverse={state.reverse}
          selected={selected?.sha || ''}
          onSelect={select}
          onClearSelection={onClose}
          hasMore={state.more && !state.error && !limited}
          onLoadMore={loadMore}
          frontiers={state.frontiers}
          pendingSources={state.pendingSources}
          topInset={34}
          refreshVersion={state.refreshVersion}
          baseHead={state.baseHead}
          defaultBranch={state.meta?.default_branch}
          info={extras.bySha}
          onVisible={watch}
          label={t('app.commitGraph', { repository: entry.repository })}
        />
      ) : (
        <MonitorEmpty state={state} />
      )}
      {selected && (
        <CommitDetails
          panelRef={details}
          style={detailsPosition}
          repository={entry.repository}
          commit={selected}
          onClose={onClose}
          info={extras}
          onMore={session.canRequest() ? entry.info.loadMore : undefined}
        />
      )}
      <MonitorStatus
        state={state}
        extras={extras}
        refreshing={refreshing}
        limited={limited}
        anonymous={anonymous}
      />
    </section>
  );
});
