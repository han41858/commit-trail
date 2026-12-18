import { PopupBackdrop } from '../shared/ui/PopupBackdrop';
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type PointerEvent,
} from 'react';
import {
  MONITOR_LIMIT,
  monitorRepository,
  normalizeMonitorRepositories,
  moveMonitorRepository,
  type MonitorRepositories,
} from './MonitorRepositories';
import type { RecentRepositories } from '../repository/RecentRepositories';
import { lowercaseField } from '../repository/repoInput';
import { monitorShareURL } from '../repository/repositoryLocation';
import type { OwnerRepositories } from '../repository/OwnerRepositories';
import { OwnerRepositoryPicker } from '../repository/OwnerRepositoryPicker';
import { useOwnerRepositoryPicker } from '../repository/useOwnerRepositoryPicker';
import { monitorSetupDropIndex } from './monitorSetupReorder';
import { LanguageSelect } from '../app/ViewOptions';
import { useI18n } from '../shared/i18n/I18nProvider';
import { formatNumber } from '../shared/i18n/format';
import type { LanguageChoice } from '../shared/i18n/language';
import { formatMessage, type Message } from '../shared/i18n/messages';

const reducedMotion = '(prefers-reduced-motion: reduce)';

type SetupDrag = {
  repository: string;
  row: HTMLLIElement;
  pointerId: number;
  index: number;
  offsetX: number;
  offsetY: number;
  height: number;
  x: number;
  y: number;
  frame: number;
};

function MonitorSetupGrip() {
  return (
    <svg
      width="16"
      height="18"
      viewBox="0 0 16 18"
      fill="currentColor"
      aria-hidden="true"
    >
      {[4, 9, 14].flatMap((y) =>
        [5, 11].map((x) => <circle key={`${x}-${y}`} cx={x} cy={y} r="1.3" />),
      )}
    </svg>
  );
}

export function MonitorSetup({
  current,
  recent,
  saved,
  owners,
  initial,
  branches,
  editing = false,
  languageChoice,
  onLanguageChange,
  onStart,
  onClose,
}: {
  current: string;
  recent: RecentRepositories;
  saved: MonitorRepositories;
  owners: OwnerRepositories;
  initial?: readonly string[];
  branches?: ReadonlyMap<string, string>;
  editing?: boolean;
  languageChoice: LanguageChoice;
  onLanguageChange: (choice: LanguageChoice) => void;
  onStart: (repositories: string[]) => void;
  onClose: () => void;
}) {
  const { language, t } = useI18n();
  const limit = formatNumber(language, MONITOR_LIMIT);
  const visits = useSyncExternalStore(recent.subscribe, recent.getSnapshot);
  const [selected, setSelected] = useState(() => {
    const names = initial ?? saved.getSnapshot();
    // An existing selection can deliberately exclude the single-view repository.
    return normalizeMonitorRepositories(
      initial !== undefined || names.length > 0 ? names : [current],
    );
  });
  const [input, setInput] = useState(''),
    [error, setError] = useState<Message | null>(null);
  const [copyStatus, setCopyStatus] = useState<
    'idle' | 'copying' | 'copied' | 'failed'
  >('idle');
  const copySequence = useRef(0);
  const [dragging, setDragging] = useState(''),
    [orderStatus, setOrderStatus] = useState<Message | null>(null);
  const dialog = useRef<HTMLElement>(null),
    addArea = useRef<HTMLDivElement>(null),
    scrollArea = useRef<HTMLDivElement>(null),
    field = useRef<HTMLInputElement>(null),
    list = useRef<HTMLOListElement>(null),
    preview = useRef<HTMLDivElement>(null);
  const ownerPicker = useOwnerRepositoryPicker(
    owners,
    input,
    addArea,
    field,
    selected.length < MONITOR_LIMIT,
  );
  const drag = useRef<SetupDrag | null>(null);
  const beforeMove = useRef<Map<
    HTMLLIElement,
    { layoutTop: number; paintedTop: number }
  > | null>(null);
  const rowAnimations = useRef(new Map<HTMLLIElement, Animation>());
  const available =
    selected.length < MONITOR_LIMIT
      ? visits.entries.filter((entry) => !selected.includes(entry.repository))
      : [];
  useEffect(() => {
    dialog.current?.focus();
  }, []);
  useEffect(
    () => () => {
      copySequence.current++;
    },
    [],
  );
  useEffect(() => {
    if (copyStatus !== 'copied' && copyStatus !== 'failed') return;
    const timer = window.setTimeout(() => setCopyStatus('idle'), 2000);
    return () => window.clearTimeout(timer);
  }, [copyStatus]);
  useEffect(() => {
    const motion = window.matchMedia(reducedMotion);
    const animations = rowAnimations.current;
    function stopAnimations() {
      for (const animation of animations.values()) animation.cancel();
      animations.clear();
    }
    motion.addEventListener('change', stopAnimations);
    return () => {
      motion.removeEventListener('change', stopAnimations);
      if (drag.current) window.cancelAnimationFrame(drag.current.frame);
      drag.current = null;
      stopAnimations();
    };
  }, []);
  useLayoutEffect(() => {
    const previous = beforeMove.current;
    beforeMove.current = null;
    const element = list.current;
    if (!previous || !element || window.matchMedia(reducedMotion).matches)
      return;
    const animations = rowAnimations.current;
    for (const [row, before] of previous) {
      if (row.parentElement !== element) continue;
      const top = row.offsetTop;
      if (before.layoutTop === top) continue;
      animations.get(row)?.cancel();
      animations.delete(row);
      const dy = before.paintedTop - top;
      if (Math.abs(dy) < 0.5) continue;
      const animation = row.animate(
        [{ transform: `translateY(${dy}px)` }, { transform: 'translateY(0)' }],
        { duration: 140, easing: 'ease-out' },
      );
      animations.set(row, animation);
      animation.onfinish = () => {
        if (animations.get(row) === animation) animations.delete(row);
      };
    }
  }, [selected]);
  function resetCopy() {
    copySequence.current++;
    setCopyStatus('idle');
  }
  function addRepositories(repositories: readonly string[]) {
    setSelected((names) =>
      normalizeMonitorRepositories([...names, ...repositories]),
    );
    setInput('');
    setError(null);
    resetCopy();
    setOrderStatus(null);
  }
  function add(value: string) {
    let repository: string;
    try {
      repository = monitorRepository(value);
    } catch {
      setError({ key: 'monitor.invalidRepository' });
      return;
    }
    if (selected.includes(repository)) {
      setError({ key: 'monitor.alreadySelected' });
      return;
    }
    if (selected.length >= MONITOR_LIMIT) {
      setError({ key: 'monitor.selectionLimit', params: { count: limit } });
      return;
    }
    addRepositories([repository]);
  }
  async function copyLink() {
    const sequence = ++copySequence.current;
    setCopyStatus('copying');
    try {
      await navigator.clipboard.writeText(
        monitorShareURL(
          location.href,
          selected,
          selected.map((repository) => branches?.get(repository)),
        ),
      );
      if (sequence === copySequence.current) setCopyStatus('copied');
    } catch {
      if (sequence === copySequence.current) setCopyStatus('failed');
    }
  }
  function move(repository: string, index: number) {
    setSelected((names) => moveMonitorRepository(names, repository, index));
    resetCopy();
  }
  function positionPreview(current: SetupDrag) {
    if (preview.current)
      preview.current.style.transform = `translate3d(${current.x - current.offsetX}px, ${current.y - current.offsetY}px, 0)`;
  }
  function updateDragTarget(current: SetupDrag) {
    const element = list.current;
    if (!element) return;
    const rows = [...element.children] as HTMLLIElement[];
    const listTop = element.getBoundingClientRect().top;
    const centerY = current.y - current.offsetY + current.height / 2;
    const target = monitorSetupDropIndex(rows, listTop, centerY);
    if (target === undefined || current.index === target) return;

    // Capture the visible positions once before React reorders the keyed rows.
    // Transforms are useful for this animation snapshot, not for hit testing.
    if (!beforeMove.current && !window.matchMedia(reducedMotion).matches) {
      const positions = new Map<
        HTMLLIElement,
        { layoutTop: number; paintedTop: number }
      >();
      for (const row of rows) {
        if (row === current.row) continue;
        positions.set(row, {
          layoutTop: row.offsetTop,
          paintedTop: row.getBoundingClientRect().top - listTop,
        });
      }
      beforeMove.current = positions;
    }
    current.index = target;
    move(current.repository, target);
  }
  function scrollDrag(current: SetupDrag, lastTime: number, time: number) {
    const panel = scrollArea.current;
    if (drag.current !== current || !panel) return;
    const rect = panel.getBoundingClientRect();
    const edge = Math.min(28, rect.height / 2);
    const step = Math.min(12, (time - lastTime) * 0.72);
    const top = panel.scrollTop;
    if (current.y > rect.bottom - edge) panel.scrollTop += step;
    else if (current.y < rect.top + edge) panel.scrollTop -= step;
    if (panel.scrollTop !== top) updateDragTarget(current);
    current.frame = window.requestAnimationFrame((next) =>
      scrollDrag(current, time, next),
    );
  }
  function startDrag(
    event: PointerEvent<HTMLButtonElement>,
    repository: string,
    index: number,
  ) {
    const element = list.current;
    const row = event.currentTarget.closest('li');
    const ghost = preview.current;
    if (
      !event.isPrimary ||
      event.button !== 0 ||
      drag.current ||
      selected.length < 2 ||
      !element ||
      !row ||
      !ghost
    )
      return;
    event.preventDefault();
    event.currentTarget.focus({ preventScroll: true });
    const rect = row.getBoundingClientRect();
    rowAnimations.current.get(row)?.cancel();
    rowAnimations.current.delete(row);
    const current: SetupDrag = {
      repository,
      row,
      pointerId: event.pointerId,
      index,
      offsetX: event.clientX - rect.left,
      offsetY: event.clientY - rect.top,
      height: rect.height,
      x: event.clientX,
      y: event.clientY,
      frame: 0,
    };
    drag.current = current;
    ghost.style.width = `${rect.width}px`;
    ghost.style.height = `${rect.height}px`;
    positionPreview(current);
    setDragging(repository);
    setOrderStatus(null);
    element.setPointerCapture(current.pointerId);
    current.frame = window.requestAnimationFrame((time) =>
      scrollDrag(current, time, time),
    );
  }
  function finishDrag(event: PointerEvent<HTMLOListElement>) {
    const current = drag.current;
    if (!current || current.pointerId !== event.pointerId) return;
    drag.current = null;
    window.cancelAnimationFrame(current.frame);
    setDragging('');
    if (list.current?.hasPointerCapture(current.pointerId))
      list.current.releasePointerCapture(current.pointerId);
    setOrderStatus({
      key: 'monitor.moved',
      params: {
        repository: current.repository,
        position: current.index + 1,
        total: selected.length,
      },
    });
  }
  return (
    <PopupBackdrop
      className="monitor-setup-backdrop popup-backdrop-centered"
      onClose={onClose}
    >
      <section
        className="monitor-setup floating-panel"
        ref={dialog}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="monitor-setup-title"
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            onClose();
          }
          if (event.key === 'Tab') {
            const controls = dialog.current?.querySelectorAll<HTMLElement>(
              'button:not(:disabled),input:not(:disabled),select:not(:disabled)',
            );
            if (!controls?.length) return;
            const first = controls[0],
              last = controls[controls.length - 1];
            if (
              event.shiftKey &&
              (document.activeElement === first ||
                document.activeElement === dialog.current)
            ) {
              event.preventDefault();
              last.focus();
            } else if (!event.shiftKey && document.activeElement === last) {
              event.preventDefault();
              first.focus();
            }
          }
        }}
      >
        <button
          className="close"
          aria-label={t('monitor.closeSetup')}
          title={t('monitor.closeSetup')}
          onClick={onClose}
        >
          ×
        </button>
        <h2 id="monitor-setup-title">
          {t(editing ? 'monitor.manage' : 'app.splitView')}
        </h2>
        <div
          className="monitor-setup-body"
          data-reordering={Boolean(dragging)}
          ref={scrollArea}
          onScroll={(event) => {
            if (drag.current && event.target === event.currentTarget)
              updateDragTarget(drag.current);
          }}
        >
          <p>{t('monitor.setupIntro', { count: limit })}</p>
          {editing && (
            <div className="monitor-language">
              <LanguageSelect
                choice={languageChoice}
                onChange={onLanguageChange}
              />
            </div>
          )}
          <ol
            className="monitor-selected"
            ref={list}
            aria-label={t('monitor.selectedRepositories')}
            onPointerMove={(event) => {
              const current = drag.current;
              if (!current || current.pointerId !== event.pointerId) return;
              current.x = event.clientX;
              current.y = event.clientY;
              positionPreview(current);
              updateDragTarget(current);
            }}
            onPointerUp={finishDrag}
            onPointerCancel={finishDrag}
            onLostPointerCapture={finishDrag}
          >
            {selected.map((repository, index) => (
              <li
                key={repository}
                className="monitor-selected-row"
                data-dragging={dragging === repository}
              >
                <button
                  type="button"
                  className="monitor-drag"
                  aria-label={t('monitor.reorder', { repository })}
                  aria-description={t('monitor.setupReorderHelp')}
                  aria-pressed={dragging === repository}
                  disabled={selected.length < 2}
                  title={t('monitor.setupReorderHelp')}
                  onPointerDown={(event) => startDrag(event, repository, index)}
                  onKeyDown={(event) => {
                    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown')
                      return;
                    event.preventDefault();
                    if (drag.current) return;
                    const target = Math.max(
                      0,
                      Math.min(
                        selected.length - 1,
                        index + (event.key === 'ArrowDown' ? 1 : -1),
                      ),
                    );
                    move(repository, target);
                    setOrderStatus({
                      key: 'monitor.moved',
                      params: {
                        repository,
                        position: target + 1,
                        total: selected.length,
                      },
                    });
                  }}
                >
                  <MonitorSetupGrip />
                </button>
                <span className="monitor-selected-name" title={repository}>
                  {repository}
                </span>
                <button
                  type="button"
                  aria-label={t('monitor.removeRepository', { repository })}
                  title={t('monitor.removeRepository', { repository })}
                  onClick={() => {
                    setSelected((names) =>
                      names.filter((name) => name !== repository),
                    );
                    setError(null);
                    resetCopy();
                    setOrderStatus(null);
                  }}
                >
                  ×
                </button>
              </li>
            ))}
          </ol>
          <div
            className="monitor-order-status"
            role="status"
            aria-live="polite"
          >
            {orderStatus && formatMessage(language, orderStatus)}
          </div>
          <div ref={addArea} className="monitor-owner-input">
            <form
              className="monitor-add"
              onSubmit={(event) => {
                event.preventDefault();
                setError(null);
                if (ownerPicker.submit(input)) return;
                ownerPicker.close();
                add(input);
                field.current?.focus();
              }}
            >
              <input
                ref={field}
                aria-label={t('monitor.repositoryInput')}
                placeholder={t('monitor.repositoryPlaceholder')}
                autoComplete="off"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                value={input}
                onKeyDown={ownerPicker.keyDown}
                onChange={(event) => {
                  setInput(lowercaseField(event.currentTarget));
                  setError(null);
                }}
              />
              <button type="submit" disabled={selected.length >= MONITOR_LIMIT}>
                {t('monitor.add')}
              </button>
            </form>
            {ownerPicker.showing && (
              <OwnerRepositoryPicker
                model={owners}
                inline
                excluded={selected}
                disabled={selected.length >= MONITOR_LIMIT}
                onClose={() => ownerPicker.close(true)}
                onSelect={(repository) => {
                  add(repository);
                  ownerPicker.close(true);
                }}
                selectionLimit={MONITOR_LIMIT - selected.length}
                onSelectMany={(repositories) => {
                  addRepositories(repositories);
                  ownerPicker.close(true);
                }}
              />
            )}
          </div>
          {error && (
            <p className="monitor-setup-error" role="alert">
              {formatMessage(language, error)}
            </p>
          )}
          {available.length > 0 && (
            <>
              <h3>{t('monitor.recentRepositories')}</h3>
              <div className="monitor-recent">
                {available.map((entry) => (
                  <button
                    type="button"
                    key={entry.repository}
                    title={entry.repository}
                    aria-label={t('monitor.addRepository', {
                      repository: entry.repository,
                    })}
                    onClick={() => add(entry.repository)}
                  >
                    <span>{entry.repository}</span>
                  </button>
                ))}
              </div>
            </>
          )}
          <p className="monitor-share-note">{t('monitor.shareNote')}</p>
          <div className="monitor-copy-status" role="status" aria-live="polite">
            {copyStatus === 'copied'
              ? t('monitor.linkCopied')
              : copyStatus === 'failed'
                ? t('monitor.linkCopyFailed')
                : null}
          </div>
        </div>
        <div className="monitor-setup-actions">
          <small>
            {t('monitor.selectionCount', {
              count: formatNumber(language, selected.length),
              total: limit,
            })}
          </small>
          <button
            type="button"
            className="monitor-copy"
            data-state={copyStatus}
            aria-label={t('monitor.copyLink')}
            aria-busy={copyStatus === 'copying'}
            disabled={!selected.length || copyStatus === 'copying'}
            onClick={() => void copyLink()}
          >
            {t(
              copyStatus === 'copied'
                ? 'monitor.copied'
                : copyStatus === 'failed'
                  ? 'monitor.copyFailed'
                  : 'monitor.copyLink',
            )}
          </button>
          <button
            type="button"
            className="primary"
            disabled={!selected.length}
            onClick={() => onStart(selected)}
          >
            {t(editing ? 'monitor.apply' : 'monitor.start')}
          </button>
        </div>
        <div
          className="monitor-selected-row monitor-selected-preview"
          ref={preview}
          aria-hidden="true"
        >
          {dragging && (
            <>
              <span className="monitor-selected-preview-action monitor-drag">
                <MonitorSetupGrip />
              </span>
              <span className="monitor-selected-name">{dragging}</span>
              <span className="monitor-selected-preview-action">×</span>
            </>
          )}
        </div>
      </section>
    </PopupBackdrop>
  );
}
