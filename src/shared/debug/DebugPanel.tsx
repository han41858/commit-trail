import { useState, useSyncExternalStore, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { debug } from './debug';
import { requestActivity } from '../github/requestActivity';
import { useI18n } from '../i18n/I18nProvider';
import { formatClockTime, formatNumber } from '../i18n/format';
import './debug.css';

function Panel() {
  const { language, t } = useI18n();
  const number = (value: number) => formatNumber(language, value);
  const optionalNumber = (value: number | null) =>
    value === null ? t('debug.unknown') : number(value);
  const ms = (value: number) =>
    t('debug.milliseconds', {
      value: formatNumber(language, value, {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      }),
    });
  const data = useSyncExternalStore(debug.subscribe, debug.getSnapshot);
  const active = useSyncExternalStore(
    requestActivity.subscribe,
    requestActivity.getSnapshot,
  );
  const queued = useSyncExternalStore(
    requestActivity.subscribeQueue,
    requestActivity.getQueuedSnapshot,
  );
  const [dock, setDock] = useState('bottom-right'),
    [copied, setCopied] = useState<'debug.copied' | 'debug.copyFailed' | null>(
      null,
    );
  async function copy() {
    try {
      await navigator.clipboard.writeText(debug.diagnostics());
      setCopied('debug.copied');
    } catch {
      setCopied('debug.copyFailed');
    }
  }
  const completed = Object.values(data.api.statuses).reduce(
    (sum, count) => sum + count,
    0,
  );
  const api = data.api,
    graph = data.graph,
    lastLayout = data.layouts.at(-1),
    lastRender = data.renders.at(-1);
  return (
    <section
      className={`debug-panel debug-${dock}`}
      data-debug-ui
      role="dialog"
      aria-label={t('debug.title')}
      aria-modal="false"
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.stopPropagation();
          debug.setMode('button');
        }
      }}
    >
      <header>
        <strong>{t('debug.title')}</strong>
        <button
          aria-label={t('debug.close')}
          onClick={() => debug.setMode('button')}
        >
          ×
        </button>
      </header>
      <div className="debug-body">
        <label className="debug-dock">
          {t('debug.position')}{' '}
          <select
            aria-label={t('debug.position')}
            value={dock}
            onChange={(event) => setDock(event.target.value)}
          >
            <option value="bottom-right">{t('debug.bottomRight')}</option>
            <option value="top-right">{t('debug.topRight')}</option>
            <option value="bottom-left">{t('debug.bottomLeft')}</option>
            <option value="top-left">{t('debug.topLeft')}</option>
          </select>
        </label>
        <h3>{t('debug.api')}</h3>
        <p>
          {t('debug.httpRequests', {
            requests: number(api.requests),
            active: number(active),
            queued: number(queued),
          })}
        </p>
        <p>
          {t('debug.conditional', {
            conditional: number(api.conditional),
            notModified: number(api.notModified),
          })}
          <br />
          {t('debug.cache', {
            hits: number(api.memoryHits),
            shared: number(api.shared),
          })}
          <br />
          {t('debug.failures', {
            failed: number(api.failed),
            cancelled: number(api.cancelled),
            queued: number(api.queuedCancelled),
          })}
          <br />
          {t('debug.overlap', { count: number(api.duplicates) })}
        </p>
        <p>
          {t('debug.httpTime', {
            average: ms(completed ? api.totalMs / completed : 0),
            max: ms(api.maxMs),
          })}
        </p>
        <table>
          <caption>{t('debug.apiTypes')}</caption>
          <tbody>
            {Object.entries(api.types).map(([kind, count]) => (
              <tr key={kind}>
                <th scope="row">{kind}</th>
                <td>{number(count)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p>
          {t('debug.httpStatus')}{' '}
          {Object.entries(api.statuses)
            .map(([status, count]) => `${status}: ${number(count)}`)
            .join(' · ') || '—'}
        </p>
        <h3>{t('debug.rateHeaders')}</h3>
        {data.rates.length ? (
          data.rates.map((rate) => (
            <p key={rate.resource}>
              {t('debug.rate', {
                resource: rate.resource,
                remaining: optionalNumber(rate.remaining),
                limit: optionalNumber(rate.limit),
                used: optionalNumber(rate.used),
              })}
              <br />
              {t('debug.rateReset', {
                time:
                  rate.resetAt === null
                    ? t('debug.unknown')
                    : formatClockTime(language, rate.resetAt),
                delta: optionalNumber(rate.observedUsedDelta),
              })}
            </p>
          ))
        ) : (
          <p>{t('debug.noHeaders')}</p>
        )}
        <small>{t('debug.rateNote')}</small>
        <h3>{t('debug.graph')}</h3>
        <p>
          {t('debug.graphCommits', {
            loaded: number(graph.loaded),
            visible: number(graph.visible),
            drawn: number(graph.drawn),
          })}
          <br />
          {t('debug.graphLanes', {
            branches: number(graph.branches),
            lanes: number(graph.lanes),
          })}
          <br />
          {t('debug.dag', {
            time: lastLayout ? ms(lastLayout.ms) : '—',
            count: number(data.layoutCount),
          })}
          <br />
          {t('debug.canvas', {
            time: lastRender ? ms(lastRender.ms) : '—',
            count: number(data.renderCount),
          })}
        </p>
        <h3>{t('debug.refreshes')}</h3>
        {[...data.cycles].reverse().map((cycle) => (
          <details key={cycle.id}>
            <summary>
              {t('debug.cycle', {
                id: cycle.id,
                kind: cycle.kind,
                time: ms(cycle.durationMs),
                requests: number(cycle.requests),
              })}
            </summary>
            <p>
              {t('debug.cycleCache', {
                outcome: cycle.outcome,
                notModified: number(cycle.notModified),
                hits: number(cycle.memoryHits),
                shared: number(cycle.shared),
              })}
              <br />
              {t('debug.cycleCommits', {
                added: number(cycle.commitsAdded),
                changed: number(cycle.commitsChanged),
                removed: number(cycle.commitsRemoved),
              })}
              <br />
              {t('debug.cycleBranches', {
                added: number(cycle.branchesAdded),
                changed: number(cycle.branchesChanged),
                removed: number(cycle.branchesRemoved),
              })}
              <br />
              {t('debug.cycleMetadata', {
                tags: number(cycle.tagsChanged),
                releases: number(cycle.releasesChanged),
                actions: number(cycle.actionsChanged),
              })}
              <br />
              {t('debug.cycleRendering', {
                layouts: number(cycle.layouts),
                layoutTime: ms(cycle.layoutMs),
                renders: number(cycle.renders),
                renderTime: ms(cycle.renderMs),
              })}
            </p>
          </details>
        ))}
        <details>
          <summary>{t('debug.samples')}</summary>
          <pre>
            {JSON.stringify(
              { http: data.requests, dag: data.layouts, canvas: data.renders },
              null,
              2,
            )}
          </pre>
        </details>
        <small>{t('debug.memoryNote')}</small>
      </div>
      <div className="debug-tools">
        <button onClick={() => void copy()}>{t('debug.copy')}</button>
        <button onClick={debug.print}>{t('debug.console')}</button>
        <button onClick={debug.reset}>{t('debug.reset')}</button>
        <button onClick={() => debug.setMode('off')}>
          {t('debug.disable')}
        </button>
        <span role="status">{copied ? t(copied) : ''}</span>
      </div>
    </section>
  );
}
// Loaded on demand by DebugRoot, so users who never enable debug mode do not download the panel or its styles.
export default function DebugUI({
  mode,
  panelHost,
}: {
  mode: 'button' | 'panel';
  panelHost: RefObject<HTMLElement | null>;
}) {
  const { t } = useI18n();
  // Movable diagnostics are not bottom notices; retain the app's theme in the portal.
  if (mode === 'panel')
    return panelHost.current
      ? createPortal(<Panel />, panelHost.current)
      : null;
  return (
    <button
      className="debug-entry"
      data-debug-ui
      aria-label={t('debug.open')}
      onKeyDown={(event) => {
        if (event.key === 'Escape') event.stopPropagation();
      }}
      onClick={() => debug.setMode('panel')}
    >
      {t('debug.entry')}
    </button>
  );
}
