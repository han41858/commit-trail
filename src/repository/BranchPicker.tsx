import { useEffect, useRef, useState } from 'react';
import { useI18n } from '../shared/i18n/I18nProvider';
import { formatNumber } from '../shared/i18n/format';
import { formatMessage } from '../shared/i18n/messages';
import { History, type HistorySnapshot } from './history';
import {
  useRetryCountdown,
  retryLabel,
} from '../shared/refresh/useRetryCountdown';
import {
  mergedCount,
  preferredBranch,
  recommendBranches,
  RECOMMENDATION_LIMIT,
} from './recommendations';

export function BranchPicker({
  history,
  state,
  onPicked,
}: {
  history: History;
  state: HistorySnapshot;
  onPicked: (name: string) => void;
}) {
  const { language, t } = useI18n();
  const searchLimit = 50;
  const [open, setOpen] = useState(false),
    [query, setQuery] = useState('');
  const container = useRef<HTMLDivElement>(null);
  const retrySeconds = useRetryCountdown(state.ranking.retryAt);
  useEffect(() => {
    if (open) void history.loadRecommendations();
  }, [open, state.repo, history]);
  useEffect(() => {
    setOpen(false);
    setQuery('');
  }, [state.repo]);
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (!container.current?.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        container.current?.querySelector('button')?.focus();
      }
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);
  const recommended = recommendBranches(
    state.branches,
    state.ranking.counts,
    state.meta?.default_branch || '',
  );
  const preferred = preferredBranch(
    state.branches,
    state.meta?.default_branch || '',
  );
  const search = query.trim();
  const matches = state.branches
    .filter((b) => b.name.toLowerCase().includes(search.toLowerCase()))
    .sort((a, b) => a.name.localeCompare(b.name));
  const shown = search ? matches.slice(0, searchLimit) : recommended;
  function choose(name: string) {
    setOpen(false);
    if (name === state.base) return;
    void history.chooseBase(name);
    onPicked(name);
  }
  async function find() {
    if (!search) return;
    if (await history.findBranch(search)) {
      if (
        history.getSnapshot().repo === state.repo &&
        history.getSnapshot().base !== state.base
      )
        onPicked(history.getSnapshot().base);
      setOpen(false);
    }
  }
  return (
    <div className="base-picker branch-picker" ref={container}>
      <button
        id="base-branch"
        className="branch-trigger"
        aria-label={t('branch.label')}
        aria-expanded={open}
        aria-controls="branch-menu"
        disabled={!state.branches.length}
        onClick={() => setOpen(!open)}
      >
        <span>{state.base || t('branch.label')}</span>
        <span aria-hidden="true">⌄</span>
      </button>
      {open && (
        <section
          className="branch-menu floating-panel"
          id="branch-menu"
          aria-label={t('branch.choose')}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void find();
            }}
          >
            <input
              autoFocus
              aria-label={t('branch.search')}
              placeholder={t('branch.searchPlaceholder')}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            {search && (
              <button disabled={state.branchSearch.busy} type="submit">
                {t(
                  state.branchSearch.busy
                    ? 'branch.finding'
                    : 'branch.findExact',
                )}
              </button>
            )}
          </form>
          <div className="branch-heading">
            {search
              ? t('branch.matching')
              : t('branch.recommended', {
                  count: formatNumber(language, RECOMMENDATION_LIMIT),
                })}
          </div>
          {!search && (
            <div className="ranking-status" aria-live="polite">
              {state.ranking.busy
                ? t('branch.counting')
                : state.ranking.error
                  ? formatMessage(language, state.ranking.error)
                  : state.ranking.complete
                    ? t('branch.recentMerges')
                    : t('branch.partialCount', {
                        count: formatNumber(language, state.ranking.scanned),
                      })}
            </div>
          )}
          {state.refreshNotice && (
            <p className="ranking-status" role="status">
              {formatMessage(language, state.refreshNotice)}
            </p>
          )}
          <div className="branch-options">
            {shown.map((b) => {
              const count = mergedCount(state.ranking.counts, b.name);
              return (
                <button
                  key={b.name}
                  className="branch-option"
                  aria-label={t('branch.use', { branch: b.name })}
                  aria-pressed={state.base === b.name}
                  onClick={() => choose(b.name)}
                >
                  <span className="branch-name">{b.name}</span>
                  <span className="branch-badges">
                    {b.name === preferred && (
                      <small>{t('branch.preferred')}</small>
                    )}
                    <small>
                      {state.ranking.complete
                        ? t('branch.mergedCount', {
                            count: formatNumber(language, count),
                          })
                        : count
                          ? t('branch.partialMergedCount', {
                              count: formatNumber(language, count),
                            })
                          : '—'}
                    </small>
                  </span>
                </button>
              );
            })}
            {shown.length === 0 && <p>{t('branch.noMatches')}</p>}
          </div>
          {search && (
            <small className="search-hint">
              {matches.length > searchLimit
                ? t('branch.cappedSearchHint', {
                    count: formatNumber(language, searchLimit),
                  })
                : t('branch.searchHint')}
            </small>
          )}
          {state.branchSearch.error && (
            <p className="branch-search-error" role="status">
              {formatMessage(language, state.branchSearch.error)}
            </p>
          )}
          <div className="branch-actions">
            {!search && !state.ranking.complete && (
              <button
                disabled={state.ranking.busy || retrySeconds > 0}
                onClick={() => void history.loadRecommendations()}
              >
                {retrySeconds
                  ? retryLabel(retrySeconds, language)
                  : state.ranking.error
                    ? t('branch.retryRanking')
                    : t('branch.continueRanking')}
              </button>
            )}
            {state.moreBranches && (
              <button
                disabled={state.busy}
                onClick={() => void history.loadBranches()}
              >
                {t('branch.loadMore')}
              </button>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
