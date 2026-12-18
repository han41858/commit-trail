import { useI18n } from '../shared/i18n/I18nProvider';
import { formatDateTime, formatNumber } from '../shared/i18n/format';
import { formatMessage } from '../shared/i18n/messages';
import { commitInfoErrorSection } from '../repository/CommitInfoStore';
import type { InfoSnapshot } from '../repository/CommitInfoStore';
import { useEffect, useState } from 'react';
import {
  activeRun,
  attempt,
  runStatus,
  runElapsed,
  actionsElapsed,
  completedJobCount,
} from '../shared/github/CommitInfo';
import { ActionStatusIcon } from './ActionStatusIcon';
import { watchActionsElapsed } from './actionsElapsedClock';
const link = (url: string) =>
  url.startsWith('https://github.com/') ? url : '#';
export function CommitExtras({
  sha,
  info,
}: {
  sha: string;
  info: InfoSnapshot;
}) {
  const { language, t } = useI18n();
  const number = (value: number) => formatNumber(language, value);
  const percent = (value: number) =>
    formatNumber(language, Math.floor(value * 100) / 100, { style: 'percent' });
  const data = info.bySha.get(sha),
    summary = data?.actions;
  const [now, setNow] = useState(() => Date.now());
  const ticking = !!data?.runs.some(
    (run) =>
      activeRun(run) && Number.isFinite(Date.parse(run.run_started_at || '')),
  );
  useEffect(() => {
    if (!ticking) return;
    return watchActionsElapsed(setNow);
  }, [ticking]);
  const elapsed = actionsElapsed(data?.runs || [], now, language);
  return (
    <div className="commit-extras">
      {!!data?.tags.length && (
        <section className="version-row" aria-label={t('graph.tags')}>
          <span className="version-icon" aria-hidden="true">
            🏷️
          </span>
          <div className="tag-list">
            {data.tags.map((tag) => (
              <a
                href={link(tag.url)}
                key={tag.name}
                target="_blank"
                rel="noreferrer"
              >
                {tag.name}
              </a>
            ))}
          </div>
        </section>
      )}
      {!!data?.releases.length && (
        <section aria-label={t('graph.releases')}>
          {data.releases.map((release) => {
            const name = release.name?.trim() || release.tag_name,
              meta = [
                name !== release.tag_name ? release.tag_name : '',
                release.draft
                  ? t('graph.releaseDraft')
                  : release.prerelease
                    ? t('graph.prerelease')
                    : '',
                release.published_at &&
                Number.isFinite(Date.parse(release.published_at))
                  ? formatDateTime(language, new Date(release.published_at), {
                      year: 'numeric',
                      month: 'numeric',
                      day: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                      second: '2-digit',
                      hourCycle: 'h23',
                    })
                  : '',
              ]
                .filter(Boolean)
                .join(' · ');
            return (
              <div className="release-info" key={release.id}>
                <div className="version-row">
                  <span className="version-icon" aria-hidden="true">
                    🚀
                  </span>
                  <a
                    href={link(release.html_url)}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {name}
                  </a>
                </div>
                {meta && <small className="release-meta">{meta}</small>}
              </div>
            );
          })}
        </section>
      )}
      <section aria-label="GitHub Actions">
        <h3 className="actions-heading">
          Actions
          {summary &&
            ['running', 'queued'].includes(summary.state) &&
            summary.ratio !== null &&
            summary.total !== null && (
              <span
                className="actions-job-summary"
                aria-label={t('graph.jobsCompleted', {
                  done: number(summary.done ?? 0),
                  total: number(summary.total),
                })}
              >
                {t('graph.jobsRatio', {
                  done: number(summary.done ?? 0),
                  total: number(summary.total),
                })}{' '}
                ({percent(summary.ratio)})
              </span>
            )}
          {elapsed && (
            <span
              className="actions-elapsed"
              aria-label={t('graph.totalElapsedValue', { elapsed })}
              title={t('graph.totalElapsed')}
            >
              <svg viewBox="0 0 16 16" aria-hidden="true">
                <circle cx="8" cy="8" r="6" />
                <path d="M8 4.5V8l2.5 1.5" />
              </svg>
              {elapsed}
            </span>
          )}
        </h3>
        {data?.runs.map((run) => {
          const jobs = completedJobCount(run, info.jobs),
            status = runStatus(run, language),
            name =
              run.name ||
              t('graph.workflowId', { id: number(run.workflow_id) }),
            duration = runElapsed(run, now, language) || '—',
            runAttempt = number(attempt(run)),
            jobLabel = jobs
              ? t('graph.jobsCompleted', {
                  done: number(jobs.completed),
                  total: number(jobs.total),
                })
              : t('graph.unconfirmedJobs');
          return (
            <div className="run-info" key={run.id}>
              <div className="run-heading">
                <ActionStatusIcon status={status} />
                <a
                  href={link(run.html_url)}
                  title={name}
                  target="_blank"
                  rel="noreferrer"
                >
                  {name}
                </a>
                {activeRun(run) && (
                  <span
                    className="run-job-count"
                    aria-label={jobLabel}
                    title={jobLabel}
                  >
                    {jobs
                      ? `${number(jobs.completed)}/${number(jobs.total)}`
                      : '?/?'}
                  </span>
                )}
              </div>
              <small
                className="run-elapsed"
                title={t('graph.elapsedAttempt', {
                  duration,
                  attempt: runAttempt,
                })}
              >
                {duration} · {t('graph.attempt', { attempt: runAttempt })}
              </small>
            </div>
          );
        })}
        {!data?.runs.length && !info.errors.actions && (
          <p className="metadata-note">
            {info.checked.has(sha)
              ? t('graph.noRuns')
              : info.busy
                ? t('graph.checkingActions')
                : t('graph.incompleteActions')}
          </p>
        )}
      </section>
      {Object.entries(info.errors).map(([kind, error]) => (
        <p className="metadata-error" key={kind}>
          {t(commitInfoErrorSection(kind))}: {formatMessage(language, error)}
        </p>
      ))}
    </div>
  );
}
