import {
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent,
} from 'react';
import { PopupBackdrop } from '../shared/ui/PopupBackdrop';
import { fitRepositoryName } from './fitRepositoryName';
import { useI18n } from '../shared/i18n/I18nProvider';

export function MonitorRepositoryName({
  repository,
  onShowFullName,
}: {
  repository: string;
  onShowFullName: (repository: string) => void;
}) {
  const { t } = useI18n();
  const label = useRef<HTMLSpanElement>(null);
  const full = useRef<HTMLSpanElement>(null);
  const probe = useRef<HTMLSpanElement>(null);
  const reveal = useRef<HTMLButtonElement>(null);
  const press = useRef<{
    id: number;
    x: number;
    y: number;
    cancelled: boolean;
  } | null>(null);
  const [fit, setFit] = useState({ text: repository, travel: 0 });
  const [mouseHovered, setMouseHovered] = useState(false);
  const truncated = fit.text !== repository;

  useLayoutEffect(() => {
    const container = label.current!;
    const natural = full.current!;
    const sample = probe.current!;
    const button = reveal.current!;
    const update = () => {
      const width = container.getBoundingClientRect().width;
      const naturalWidth = natural.getBoundingClientRect().width;
      let text = repository;
      let travel = 0;
      if (naturalWidth > width) {
        const available = Math.max(
          0,
          width - button.getBoundingClientRect().width,
        );
        text = fitRepositoryName(repository, available, (candidate) => {
          if (candidate === repository) return naturalWidth;
          sample.textContent = candidate;
          return sample.getBoundingClientRect().width;
        });
        travel = available > 0 ? naturalWidth - available : 0;
      }
      setFit((previous) =>
        previous.text === text && previous.travel === travel
          ? previous
          : { text, travel },
      );
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(container);
    observer.observe(natural);
    return () => observer.disconnect();
  }, [repository]);

  // Do not capture the pointer or prevent native panning. Check movement even
  // if the browser dispatches a click after the finger returns to the button.
  const trackPress = (event: PointerEvent<HTMLButtonElement>) => {
    const current = press.current;
    if (
      current?.id === event.pointerId &&
      Math.hypot(event.clientX - current.x, event.clientY - current.y) > 8
    )
      current.cancelled = true;
  };

  return (
    <span
      className="monitor-repository-label"
      data-truncated={truncated}
      ref={label}
    >
      <span className="monitor-name-measurer" aria-hidden="true" ref={full}>
        {repository}
      </span>
      <span className="monitor-name-probe" aria-hidden="true" ref={probe} />
      <a
        className="monitor-repository-name"
        href={`https://github.com/${repository}`}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={repository}
        data-mouse-hovered={mouseHovered}
        data-scrollable={fit.travel > 0}
        onPointerEnter={(event) =>
          setMouseHovered(event.pointerType === 'mouse')
        }
        onPointerLeave={() => setMouseHovered(false)}
        onPointerDown={(event) => {
          if (event.pointerType !== 'mouse') setMouseHovered(false);
        }}
      >
        <span className="monitor-name-short" aria-hidden="true">
          {fit.text}
        </span>
        {fit.travel > 0 && (
          <span
            className="monitor-name-track"
            aria-hidden="true"
            style={
              {
                '--name-travel': `${-fit.travel}px`,
                '--name-duration': `${Math.max(900, fit.travel * 15)}ms`,
              } as CSSProperties
            }
          >
            {repository}
          </span>
        )}
      </a>
      <button
        type="button"
        className="monitor-name-reveal"
        ref={reveal}
        aria-label={t('monitor.showFullName', { repository })}
        title={t('monitor.showFullName', { repository })}
        aria-haspopup="dialog"
        onPointerDown={(event) => {
          if (!event.isPrimary) return;
          press.current =
            event.pointerType === 'mouse'
              ? null
              : {
                  id: event.pointerId,
                  x: event.clientX,
                  y: event.clientY,
                  cancelled: false,
                };
        }}
        onPointerMove={trackPress}
        onPointerUp={trackPress}
        onPointerCancel={(event) => {
          const current = press.current;
          if (current?.id === event.pointerId) current.cancelled = true;
        }}
        onClick={(event) => {
          const cancelled = press.current?.cancelled;
          press.current = null;
          if (event.detail !== 0 && cancelled) return;
          // Some browsers do not focus buttons on pointer activation.
          event.currentTarget.focus({ preventScroll: true });
          onShowFullName(repository);
        }}
      >
        <svg width="14" height="16" viewBox="0 0 14 16" aria-hidden="true">
          <path
            d="M2 4h10M2 8h10M2 12h6"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
        </svg>
      </button>
    </span>
  );
}

export function MonitorRepositoryNameDialog({
  repository,
  onClose,
}: {
  repository: string;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const nameId = useId();
  useLayoutEffect(() => {
    if (!dialog.current!.open) dialog.current!.showModal();
  }, []);

  return (
    <dialog
      className="monitor-name-dialog"
      ref={dialog}
      aria-labelledby={titleId}
      aria-describedby={nameId}
      onClose={onClose}
      onKeyDown={(event) => {
        // Let the native dialog close without also leaving Split view.
        if (event.key === 'Escape') event.stopPropagation();
      }}
    >
      <PopupBackdrop
        className="popup-backdrop-centered"
        onClose={() => dialog.current?.close()}
      >
        <section className="monitor-name-panel floating-panel">
          <h2 id={titleId}>{t('monitor.repositoryName')}</h2>
          <p id={nameId}>{repository}</p>
          <form method="dialog">
            <button type="submit">{t('monitor.close')}</button>
          </form>
        </section>
      </PopupBackdrop>
    </dialog>
  );
}
