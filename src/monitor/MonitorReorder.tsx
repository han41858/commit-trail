import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent,
} from 'react';
import { monitorDropTarget } from './monitorReorder';
import { useI18n } from '../shared/i18n/I18nProvider';
import { formatMessage, type Message } from '../shared/i18n/messages';
import {
  MonitorRepositoryName,
  MonitorRepositoryNameDialog,
} from './MonitorRepositoryName';

type Entry = { repository: string };
type Drag = {
  repository: string;
  entries: readonly Entry[];
  element: HTMLButtonElement;
  pointerId: number;
  from: number;
  to: number;
  startX: number;
  startY: number;
  x: number;
  y: number;
  touch: boolean;
  active: boolean;
};
type Visual = {
  repository: string;
  x: number;
  y: number;
  line: number;
  to: number;
  touch: boolean;
};

export const MonitorReorder = memo(function MonitorReorder({
  entries,
  onReorder,
}: {
  entries: readonly Entry[];
  onReorder: (repository: string, to: number) => void;
}) {
  const { language, t } = useI18n();
  const grid = useRef<HTMLDivElement>(null),
    preview = useRef<HTMLDivElement>(null),
    drag = useRef<Drag | null>(null),
    longPress = useRef<number | null>(null),
    dropAnimation = useRef<Animation | undefined>(undefined);
  const [visual, setVisual] = useState<Visual | null>(null),
    [announcement, setAnnouncement] = useState<Message | null>(null);
  const [fullRepository, setFullRepository] = useState<string | null>(null);
  const reset = useCallback((message?: Message, update = true) => {
    if (longPress.current !== null) window.clearTimeout(longPress.current);
    longPress.current = null;
    const current = drag.current;
    drag.current = null;
    if (current?.element.hasPointerCapture(current.pointerId))
      current.element.releasePointerCapture(current.pointerId);
    if (update) {
      setVisual(null);
      if (message) setAnnouncement(message);
    }
  }, []);
  useEffect(() => {
    reset();
    setFullRepository((repository) =>
      entries.some((entry) => entry.repository === repository)
        ? repository
        : null,
    );
    return () => reset(undefined, false);
  }, [entries, reset]);
  useEffect(() => {
    const cancel = () => {
      if (drag.current)
        reset({
          key: 'monitor.reorderCancelled',
          params: { repository: drag.current.repository },
        });
    };
    const escape = (event: KeyboardEvent) => {
      if (!drag.current || event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      cancel();
    };
    window.addEventListener('keydown', escape, true);
    window.addEventListener('blur', cancel);
    window.addEventListener('resize', cancel);
    return () => {
      window.removeEventListener('keydown', escape, true);
      window.removeEventListener('blur', cancel);
      window.removeEventListener('resize', cancel);
      dropAnimation.current?.cancel();
    };
  }, [reset]);
  useLayoutEffect(() => {
    if (!visual || !preview.current) return;
    const viewport = window.visualViewport,
      left = viewport?.offsetLeft || 0,
      top = viewport?.offsetTop || 0,
      width = viewport?.width || window.innerWidth,
      height = viewport?.height || window.innerHeight,
      element = preview.current;
    element.style.maxWidth = `${Math.max(0, Math.min(280, width - 16))}px`;
    element.style.minWidth = `${Math.max(0, Math.min(200, width - 16))}px`;
    const size = element.getBoundingClientRect();
    const x = visual.touch ? visual.x - size.width / 2 : visual.x + 18,
      above = visual.y - size.height - 24,
      y =
        visual.touch && above >= top + 8
          ? above
          : visual.y + (visual.touch ? 32 : 18);
    element.style.left = `${Math.max(left + 8, Math.min(x, left + width - size.width - 8))}px`;
    element.style.top = `${Math.max(top + 8, Math.min(y, top + height - size.height - 8))}px`;
  }, [visual, language]);
  function move(current: Drag) {
    const bounds = [...(grid.current?.children || [])].map((element) =>
      element.getBoundingClientRect(),
    );
    const target = monitorDropTarget(bounds, current.x, current.from);
    if (!target) return;
    if (current.to !== target.to)
      setAnnouncement({
        key: 'monitor.moving',
        params: {
          repository: current.repository,
          position: target.to + 1,
          total: entries.length,
        },
      });
    current.to = target.to;
    setVisual({
      repository: current.repository,
      x: current.x,
      y: current.y,
      line: target.left,
      to: target.to,
      touch: current.touch,
    });
  }
  function activate(current: Drag) {
    if (drag.current !== current || !current.element.isConnected) return;
    current.active = true;
    dropAnimation.current?.cancel();
    current.element.setPointerCapture(current.pointerId);
    setAnnouncement({
      key: 'monitor.moving',
      params: {
        repository: current.repository,
        position: current.from + 1,
        total: entries.length,
      },
    });
    move(current);
  }
  function finish(event: PointerEvent<HTMLButtonElement>, commit: boolean) {
    const current = drag.current;
    if (!current || current.pointerId !== event.pointerId) return;
    const valid = current.active && current.entries === entries;
    reset();
    if (commit && valid && current.from !== current.to) {
      onReorder(current.repository, current.to);
      const header = current.element.closest('h2');
      if (
        header?.isConnected &&
        !window.matchMedia('(prefers-reduced-motion: reduce)').matches
      ) {
        const style = getComputedStyle(header);
        dropAnimation.current = header.animate(
          [
            {
              backgroundColor: style.getPropertyValue('--surface'),
              boxShadow: `inset 0 0 0 2px ${style.getPropertyValue('--accent')}`,
            },
            {
              backgroundColor: 'transparent',
              boxShadow: 'inset 0 0 0 2px transparent',
            },
          ],
          { duration: 600, easing: 'ease-out' },
        );
      }
      setAnnouncement({
        key: 'monitor.moved',
        params: {
          repository: current.repository,
          position: current.to + 1,
          total: entries.length,
        },
      });
    } else if (current.active)
      setAnnouncement(
        commit && valid
          ? {
              key: 'monitor.keptPosition',
              params: {
                repository: current.repository,
                position: current.from + 1,
                total: entries.length,
              },
            }
          : {
              key: 'monitor.reorderCancelled',
              params: { repository: current.repository },
            },
      );
  }
  return (
    <>
      <div className="monitor-repositories" ref={grid}>
        {entries.map((entry, index) => (
          <h2
            className="monitor-repository"
            key={entry.repository}
            data-dragging={visual?.repository === entry.repository}
          >
            <button
              type="button"
              className="monitor-reorder-handle"
              title={t('monitor.dragToReorder')}
              aria-label={t('monitor.reorder', {
                repository: entry.repository,
              })}
              aria-description={t('monitor.columnReorderHelp')}
              aria-pressed={visual?.repository === entry.repository}
              disabled={entries.length < 2}
              onContextMenu={(event) => event.preventDefault()}
              onDragStart={(event) => event.preventDefault()}
              onClick={(event) => event.preventDefault()}
              onPointerDown={(event) => {
                if (!event.isPrimary || event.button !== 0 || drag.current)
                  return;
                const current: Drag = {
                  repository: entry.repository,
                  entries,
                  element: event.currentTarget,
                  pointerId: event.pointerId,
                  from: index,
                  to: index,
                  startX: event.clientX,
                  startY: event.clientY,
                  x: event.clientX,
                  y: event.clientY,
                  touch: event.pointerType === 'touch',
                  active: false,
                };
                drag.current = current;
                if (event.pointerType === 'touch') {
                  longPress.current = window.setTimeout(() => {
                    longPress.current = null;
                    activate(current);
                  }, 400);
                } else {
                  event.preventDefault();
                  activate(current);
                }
              }}
              onPointerMove={(event) => {
                const current = drag.current;
                if (!current || current.pointerId !== event.pointerId) return;
                current.x = event.clientX;
                current.y = event.clientY;
                if (!current.active) {
                  if (
                    Math.hypot(
                      current.x - current.startX,
                      current.y - current.startY,
                    ) > 6
                  )
                    reset({
                      key: 'monitor.reorderCancelled',
                      params: { repository: current.repository },
                    });
                  return;
                }
                event.preventDefault();
                move(current);
              }}
              onPointerUp={(event) => finish(event, true)}
              onPointerCancel={(event) => finish(event, false)}
              onLostPointerCapture={(event) => finish(event, false)}
            >
              <svg
                width="12"
                height="16"
                viewBox="0 0 16 18"
                fill="currentColor"
                aria-hidden="true"
              >
                {[4, 9, 14].flatMap((y) =>
                  [5, 11].map((x) => (
                    <circle key={`${x}-${y}`} cx={x} cy={y} r="1.3" />
                  )),
                )}
              </svg>
            </button>
            <MonitorRepositoryName
              repository={entry.repository}
              onShowFullName={setFullRepository}
            />
            <span className="monitor-repository-spacer" aria-hidden="true" />
          </h2>
        ))}
      </div>
      {visual && (
        <>
          <div
            className="monitor-drag-preview"
            ref={preview}
            aria-hidden="true"
          >
            <svg width="16" height="20" viewBox="0 0 16 18" fill="currentColor">
              {[4, 9, 14].flatMap((y) =>
                [5, 11].map((x) => (
                  <circle key={`${x}-${y}`} cx={x} cy={y} r="1.3" />
                )),
              )}
            </svg>
            <div>
              <strong>{visual.repository}</strong>
              <small>
                {t('monitor.position', {
                  position: visual.to + 1,
                  total: entries.length,
                })}
              </small>
            </div>
          </div>
          <div
            className="monitor-insertion"
            style={{
              left: Math.max(2, Math.min(visual.line, window.innerWidth - 2)),
            }}
            aria-hidden="true"
          />
        </>
      )}
      {fullRepository !== null && (
        <MonitorRepositoryNameDialog
          repository={fullRepository}
          onClose={() => setFullRepository(null)}
        />
      )}
      <div className="monitor-order-status" role="status" aria-live="polite">
        {announcement && formatMessage(language, announcement)}
      </div>
    </>
  );
});
