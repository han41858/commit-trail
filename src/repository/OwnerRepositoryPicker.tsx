import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { OwnerRepositoryScroll } from './OwnerRepositoryScroll';
import type { OwnerRepositories } from './OwnerRepositories';
import { LoadingIndicator } from '../shared/ui/LoadingIndicator';
import { MONITOR_LIMIT } from '../monitor/MonitorRepositories';
import { formatNumber } from '../shared/i18n/format';
import { useI18n } from '../shared/i18n/I18nProvider';
import { formatMessage } from '../shared/i18n/messages';
import { useRetryCountdown } from '../shared/refresh/useRetryCountdown';
import './ownerRepositories.css';

type Props = {
  id?: string;
  model: OwnerRepositories;
  onSelect: (repository: string) => void;
  onSelectMany?: (repositories: string[]) => void;
  selectionLimit?: number;
  onClose: () => void;
  inline?: boolean;
  excluded?: readonly string[];
  disabled?: boolean;
};

export function OwnerRepositoryPicker({
  id,
  model,
  onSelect,
  onSelectMany,
  selectionLimit = MONITOR_LIMIT,
  onClose,
  inline = false,
  excluded = [],
  disabled = false,
}: Props) {
  const { language, t } = useI18n();
  const snapshot = useSyncExternalStore(model.subscribe, model.getSnapshot);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState<number | null>(null);
  const [pending, setPending] = useState<string[]>([]);
  const panel = useRef<HTMLElement>(null);
  const paging = useRef(new OwnerRepositoryScroll());
  const scrollIntent = useRef(false);
  const touchY = useRef<number | null>(null);
  const field = useRef<HTMLInputElement>(null);
  const loadButton = useRef<HTMLButtonElement>(null);
  const focusAfterLoad = useRef<{ owner: string; ids: Set<number> } | null>(
    null,
  );
  const listId = useId();
  const headingId = useId();
  const hintId = useId();
  const errorId = useId();
  const publicWait = useRetryCountdown(snapshot.public.retryAt);
  const authenticatedWait = useRetryCountdown(snapshot.authenticated.retryAt);
  const sources = [
    { ...snapshot.public, wait: publicWait },
    { ...snapshot.authenticated, wait: authenticatedWait },
  ];
  const more = sources.some((source) => source.more);
  const failed = sources.filter((source) => source.error);
  const hasMoreOrError = more || failed.length > 0;
  const hasHint = hasMoreOrError || snapshot.busy;
  const canLoadMore =
    !snapshot.busy &&
    sources.some(
      (source) =>
        (source.more || !!source.error) &&
        !source.busy &&
        source.wait === 0 &&
        (source.retryAt === null || source.retryAt <= Date.now()),
    );
  const search = query.trim().toLowerCase();
  // Keep the control visible while a first-page retry clears its error in flight.
  const showLoadMore = hasHint && !search;
  const shown = snapshot.repositories.filter((repository) =>
    repository.name.toLowerCase().includes(search),
  );
  const isExcluded = (repository: string) =>
    excluded.some((name) => name.toLowerCase() === repository.toLowerCase());
  const multiple = onSelectMany !== undefined;
  const limit = Math.max(0, selectionLimit);
  const choices = pending.filter((repository) => !isExcluded(repository));
  const isPending = (repository: string) =>
    choices.some((name) => name.toLowerCase() === repository.toLowerCase());
  const isBlocked = (repository: string) =>
    isExcluded(repository) ||
    (multiple
      ? !isPending(repository) && (disabled || choices.length >= limit)
      : disabled);
  const selectable = shown.filter(
    (repository) => !isBlocked(repository.full_name),
  );
  const selected =
    selectable.find((repository) => repository.id === active) ?? selectable[0];
  const activeId = selected ? `${listId}-${selected.id}` : undefined;

  function toggle(repository: string) {
    if (isExcluded(repository)) return;
    setPending((names) => {
      const next = names.filter((name) => !isExcluded(name));
      if (next.some((name) => name.toLowerCase() === repository.toLowerCase()))
        return next.filter(
          (name) => name.toLowerCase() !== repository.toLowerCase(),
        );
      if (disabled || next.length >= limit) return next;
      return [...next, repository];
    });
  }

  function focusChoice(index: number) {
    const repository = selectable[index];
    if (!repository) return;
    scrollIntent.current = false;
    setActive(repository.id);
    document
      .getElementById(`${listId}-${repository.id}`)
      ?.focus({ preventScroll: true });
  }

  function focusLoadMore() {
    if (!showLoadMore) return false;
    scrollIntent.current = false;
    loadButton.current?.focus();
    return true;
  }

  function loadMoreWithFocus() {
    if (!canLoadMore || search) return;
    scrollIntent.current = false;
    focusAfterLoad.current = {
      owner: snapshot.owner,
      ids: new Set(snapshot.repositories.map((repository) => repository.id)),
    };
    void model.loadMore();
  }

  useEffect(() => {
    const pendingFocus = focusAfterLoad.current;
    if (!pendingFocus || snapshot.busy) return;
    focusAfterLoad.current = null;
    if (pendingFocus.owner !== snapshot.owner) return;
    const firstNew = selectable.find(
      (repository) => !pendingFocus.ids.has(repository.id),
    );
    scrollIntent.current = false;
    if (firstNew) {
      setActive(firstNew.id);
      if (multiple)
        document
          .getElementById(`${listId}-${firstNew.id}`)
          ?.focus({ preventScroll: true });
      else field.current?.focus({ preventScroll: true });
    } else if (showLoadMore && canLoadMore) loadButton.current?.focus();
    else field.current?.focus({ preventScroll: true });
  }, [snapshot, selectable, multiple, listId, showLoadMore, canLoadMore]);

  useEffect(() => {
    focusAfterLoad.current = null;
    setQuery('');
    setActive(null);
    setPending([]);
    field.current?.focus({ preventScroll: true });
  }, [snapshot.owner, multiple]);

  useLayoutEffect(() => {
    const element = panel.current;
    if (!element) return;
    const viewport = window.visualViewport;
    const anchor = element.parentElement;
    let scrollArea = inline ? anchor : null;
    while (
      scrollArea &&
      !/(auto|scroll)/.test(getComputedStyle(scrollArea).overflowY)
    )
      scrollArea = scrollArea.parentElement;
    const visibleBounds = () => {
      const viewportTop = viewport?.offsetTop || 0;
      const viewportBottom =
        viewportTop + (viewport?.height || window.innerHeight);
      if (!scrollArea) return { top: viewportTop, bottom: viewportBottom };
      const innerTop =
        scrollArea.getBoundingClientRect().top + scrollArea.clientTop;
      return {
        top: Math.max(viewportTop, innerTop),
        bottom: Math.min(viewportBottom, innerTop + scrollArea.clientHeight),
      };
    };
    const update = () => {
      const left = viewport?.offsetLeft || 0;
      const width = viewport?.width || window.innerWidth;
      if (!inline && anchor) {
        const rect = anchor.getBoundingClientRect();
        const availableWidth = Math.max(0, width - 16);
        const panelWidth = Math.min(rect.width, availableWidth);
        const x = Math.max(
          left + 8,
          Math.min(rect.left, left + width - panelWidth - 8),
        );
        element.style.maxWidth = `${availableWidth}px`;
        element.style.left = `${x - rect.left}px`;
      }
      const bounds = visibleBounds();
      const available =
        bounds.bottom -
        Math.max(bounds.top, element.getBoundingClientRect().top) -
        8;
      element.style.maxHeight = `${Math.max(0, Math.min(380, available))}px`;
    };
    const fit = () => {
      if (inline) {
        const bounds = visibleBounds();
        element.style.maxHeight = `${Math.max(0, Math.min(380, bounds.bottom - bounds.top - 8))}px`;
        element.scrollIntoView({ block: 'nearest' });
      }
      update();
    };
    fit();
    const observer = !inline && anchor ? new ResizeObserver(update) : null;
    if (anchor) observer?.observe(anchor);
    window.addEventListener('resize', fit);
    document.addEventListener('scroll', update, true);
    viewport?.addEventListener('resize', fit);
    viewport?.addEventListener('scroll', update);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', fit);
      document.removeEventListener('scroll', update, true);
      viewport?.removeEventListener('resize', fit);
      viewport?.removeEventListener('scroll', update);
    };
  }, [inline, snapshot.owner]);

  useEffect(() => {
    if (activeId)
      document.getElementById(activeId)?.scrollIntoView({ block: 'nearest' });
  }, [activeId]);

  useEffect(() => {
    paging.current.reset();
    scrollIntent.current = false;
  }, [snapshot.owner, search]);

  useLayoutEffect(() => {
    // Text reflow is not a gesture and must not request another page.
    scrollIntent.current = false;
  }, [language]);

  function scrollMore(element: HTMLDivElement, movement: number) {
    if (!scrollIntent.current) return;
    if (paging.current.request(element, movement, canLoadMore, !!search)) {
      scrollIntent.current = false;
      void model.loadMore();
    }
  }

  const scrollEvents = {
    onPointerDown: () => {
      scrollIntent.current = true;
    },
    onPointerMove: (event: React.PointerEvent<HTMLDivElement>) => {
      if (event.buttons) scrollIntent.current = true;
    },
    onKeyDownCapture: (event: React.KeyboardEvent<HTMLDivElement>) => {
      if (['ArrowDown', 'PageDown', 'End', ' '].includes(event.key))
        scrollIntent.current = true;
    },
    onWheel: (event: React.WheelEvent<HTMLDivElement>) => {
      scrollIntent.current = true;
      scrollMore(event.currentTarget, event.deltaY);
    },
    onTouchStart: (event: React.TouchEvent<HTMLDivElement>) => {
      touchY.current = event.touches[0]?.clientY ?? null;
    },
    onTouchMove: (event: React.TouchEvent<HTMLDivElement>) => {
      const y = event.touches[0]?.clientY;
      if (y === undefined || touchY.current === null) return;
      scrollIntent.current = true;
      scrollMore(event.currentTarget, touchY.current - y);
      touchY.current = y;
    },
    onScroll: (event: React.UIEvent<HTMLDivElement>) => {
      const element = event.currentTarget;
      const movement = paging.current.move(element.scrollTop);
      scrollMore(element, movement);
    },
  };

  if (!snapshot.owner) return null;

  let empty = t(
    snapshot.authenticated.enabled
      ? 'owner.emptyAccessible'
      : 'owner.emptyPublic',
  );
  if (search) empty = t('owner.noMatches');
  else if (snapshot.busy) empty = t('owner.loading');
  else if (failed.length) empty = t('owner.noneLoaded');
  else if (more) empty = t('owner.emptyPartial');

  const hint = hasMoreOrError
    ? t(search ? 'owner.clearFilter' : 'owner.scrollForMore')
    : '';
  const count = formatNumber(language, snapshot.repositories.length);
  const selectedCount = formatNumber(language, choices.length);
  const publicError = snapshot.public.error;
  const authenticatedError = snapshot.authenticated.error;

  return (
    <section
      id={id}
      ref={panel}
      className={`owner-picker${inline ? ' owner-picker-inline' : ''}`}
      role={inline ? 'region' : 'dialog'}
      aria-labelledby={headingId}
      aria-busy={snapshot.busy}
      onKeyDown={(event) => {
        if (event.nativeEvent.isComposing) return;
        if (event.key === 'Escape') {
          event.preventDefault();
          event.stopPropagation();
          onClose();
        }
      }}
    >
      <div className="owner-picker-heading">
        <strong id={headingId}>
          <span className="owner-picker-heading-name">
            {t('owner.heading', { owner: snapshot.owner })}
          </span>{' '}
          <span>
            {more
              ? t('owner.partialCount', { count })
              : t('owner.count', { count })}
          </span>
        </strong>
        {snapshot.busy && (
          <LoadingIndicator busy label={t('owner.loadingLabel')} />
        )}
        {!inline && (
          <button
            type="button"
            className="owner-picker-close"
            aria-label={t('owner.close')}
            onClick={onClose}
          >
            ×
          </button>
        )}
      </div>
      <input
        ref={field}
        data-owner-filter=""
        className="owner-repository-filter"
        aria-label={t('owner.filter')}
        role={multiple ? undefined : 'combobox'}
        aria-autocomplete={multiple ? undefined : 'list'}
        aria-haspopup={multiple ? undefined : 'listbox'}
        aria-expanded={multiple ? undefined : true}
        aria-controls={listId}
        aria-activedescendant={multiple ? undefined : activeId}
        aria-describedby={hasHint ? hintId : undefined}
        autoComplete="off"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        placeholder={t('owner.filterPlaceholder')}
        value={query}
        onChange={(event) => {
          setQuery(event.target.value);
          setActive(null);
        }}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing) return;
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            event.stopPropagation();
            if (!selectable.length) {
              if (event.key === 'ArrowDown') focusLoadMore();
              return;
            }
            if (multiple) {
              focusChoice(
                event.key === 'ArrowDown' ? 0 : selectable.length - 1,
              );
              return;
            }
            const current = selectable.findIndex(
              (repository) => repository.id === selected?.id,
            );
            if (
              event.key === 'ArrowDown' &&
              current === selectable.length - 1 &&
              focusLoadMore()
            )
              return;
            const next =
              (current +
                (event.key === 'ArrowDown' ? 1 : -1) +
                selectable.length) %
              selectable.length;
            setActive(selectable[next].id);
          } else if (event.key === 'Enter') {
            event.preventDefault();
            event.stopPropagation();
            if (selected) {
              if (multiple) toggle(selected.full_name);
              else onSelect(selected.full_name);
            }
          }
        }}
      />
      <div className="owner-picker-content" {...(inline ? scrollEvents : {})}>
        {hasHint && (
          <small id={hintId} className="owner-picker-hint">
            {snapshot.busy
              ? hint
                ? t('owner.hintWhileLoading', { hint })
                : t('owner.loading')
              : hint}
          </small>
        )}
        <div
          {...(!inline ? scrollEvents : {})}
          className="owner-repository-list"
        >
          <div
            id={listId}
            role={multiple ? 'group' : 'listbox'}
            aria-label={t('owner.list')}
            onKeyDown={(event) => {
              if (!multiple || event.nativeEvent.isComposing) return;
              const target = event.target;
              if (
                !(target instanceof HTMLInputElement) ||
                target.type !== 'checkbox'
              )
                return;
              const current = selectable.findIndex(
                (repository) => `${listId}-${repository.id}` === target.id,
              );
              if (current < 0) return;
              if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                event.preventDefault();
                event.stopPropagation();
                if (
                  event.key === 'ArrowDown' &&
                  current === selectable.length - 1 &&
                  focusLoadMore()
                )
                  return;
                focusChoice(
                  (current +
                    (event.key === 'ArrowDown' ? 1 : -1) +
                    selectable.length) %
                    selectable.length,
                );
              } else if (event.key === 'Enter') {
                event.preventDefault();
                event.stopPropagation();
                toggle(selectable[current].full_name);
              }
            }}
          >
            {shown.map((repository) => {
              const added = isExcluded(repository.full_name);
              const visibility = t(
                repository.private ? 'owner.private' : 'owner.public',
              );
              const params = { name: repository.name, visibility };
              const label = added
                ? t('owner.addedOption', params)
                : t('owner.option', params);
              const content = (
                <>
                  <span className="owner-repository-title">
                    <strong>{repository.name}</strong>
                    <small>{visibility}</small>
                  </span>
                  {repository.description && (
                    <span className="owner-repository-description">
                      {repository.description}
                    </span>
                  )}
                  {added && <small>{t('owner.alreadyAdded')}</small>}
                </>
              );
              if (multiple) {
                const blocked = isBlocked(repository.full_name);
                return (
                  <label
                    key={repository.id}
                    className="owner-repository-option owner-repository-choice"
                    data-active={active === repository.id}
                    data-disabled={blocked}
                    title={repository.full_name}
                    onPointerDown={(event) => {
                      if (event.target instanceof HTMLInputElement && !blocked)
                        return;
                      // Block the dialog's pointer focus; let native label activation
                      // focus/toggle the checkbox without inheriting keyboard focus styling.
                      event.preventDefault();
                    }}
                  >
                    <input
                      id={`${listId}-${repository.id}`}
                      type="checkbox"
                      aria-label={label}
                      checked={added || isPending(repository.full_name)}
                      disabled={blocked}
                      onFocus={() => setActive(repository.id)}
                      onChange={() => toggle(repository.full_name)}
                    />
                    <span className="owner-repository-content">{content}</span>
                  </label>
                );
              }
              return (
                <button
                  key={repository.id}
                  id={`${listId}-${repository.id}`}
                  type="button"
                  role="option"
                  aria-selected={selected?.id === repository.id}
                  aria-label={label}
                  disabled={disabled || added}
                  tabIndex={-1}
                  className="owner-repository-option"
                  title={repository.full_name}
                  onPointerDown={(event) => event.preventDefault()}
                  onClick={() => onSelect(repository.full_name)}
                >
                  {content}
                </button>
              );
            })}
          </div>
          {showLoadMore && (
            <button
              ref={loadButton}
              type="button"
              className="owner-picker-load-more"
              aria-label={t('owner.loadMoreLabel')}
              aria-describedby={`${hintId}${failed.length ? ` ${errorId}` : ''}`}
              aria-disabled={!canLoadMore}
              onFocus={() => {
                scrollIntent.current = false;
              }}
              onKeyDown={() => {
                scrollIntent.current = false;
              }}
              onClick={loadMoreWithFocus}
            >
              {t('owner.loadMore')}
            </button>
          )}
        </div>
        {!shown.length && (
          <p className="owner-picker-empty" role="status">
            {empty}
          </p>
        )}
        {failed.length > 0 && (
          <div id={errorId} className="owner-picker-actions">
            {publicError && (
              <p role="alert">
                {t('github.publicOwnerError', {
                  detail: formatMessage(language, publicError),
                })}
              </p>
            )}
            {authenticatedError && (
              <p role="alert">
                {t('github.tokenOwnerError', {
                  detail: formatMessage(language, authenticatedError),
                })}
              </p>
            )}
          </div>
        )}
      </div>
      {multiple && (
        <div className="owner-picker-selection">
          <small role="status" aria-live="polite">
            {t('owner.selected', {
              count: selectedCount,
              limit: formatNumber(language, limit),
            })}
          </small>
          <button
            type="button"
            className="primary"
            disabled={
              disabled || choices.length === 0 || choices.length > limit
            }
            onClick={() => onSelectMany(choices)}
          >
            {choices.length === 1
              ? t('owner.addOne', { count: selectedCount })
              : t('owner.addMany', { count: selectedCount })}
          </button>
        </div>
      )}
    </section>
  );
}
