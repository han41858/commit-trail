import { useI18n } from '../shared/i18n/I18nProvider';
import { formatNumber } from '../shared/i18n/format';
import { drawGraphCanvas, type BranchBadge } from './graphCanvas';
import { debug } from '../shared/debug/debug';
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  graphHoverIndex,
  graphHoverOwner,
  resolveGraphHover,
  type GraphHoverFocus,
  type GraphHoverTarget,
} from './graphHover';
import { GraphOpacity } from './graphOpacity';
import { GraphPress } from './GraphPress';
import {
  ROW,
  type Commit,
  type Branch,
  type HistoryFrontier,
} from '../shared/model';
import { priorityBranchNames } from '../repository/recommendations';
import { measuredLayout } from '../shared/debug/measuredLayout';
import { branchTracks, branchLabelContentBottom } from './branchLabels';
import { graphColors } from './graphColors';
import { dateMarkers } from './dateMarkers';
import { graphEdgeWindow } from './graphEdgeWindow';
import { emojify } from '../shared/emoji';
import { scrollPosition, scrollAnchor } from './scrollPosition';
import {
  actionText,
  attempt,
  runStatus,
  runElapsed,
  type CommitInfo,
} from '../shared/github/CommitInfo';
import {
  graphFrame,
  branchDisplayNames,
  commitVersionIcons,
  visibleHistorySources,
  visibleGraphEdges,
  GRAPH_ORIGIN,
} from './graphView';
type Props = {
  active?: boolean;
  containerResponsive?: boolean;
  columnOrder?: number;
  label?: string;
  theme: string;
  repository: string;
  commits: Commit[];
  branches: Branch[];
  branch: string;
  reverse: boolean;
  onSelect: (c: Commit) => void;
  onClearSelection: () => void;
  selected: string;
  hasMore: boolean;
  onLoadMore: (sources?: string[]) => void;
  frontiers: HistoryFrontier[];
  pendingSources: string[];
  topInset: number;
  baseHead?: string;
  defaultBranch?: string;
  refreshVersion?: number;
  info?: ReadonlyMap<string, CommitInfo>;
  onVisible?: (shas: string[]) => void;
};
export function Graph({
  active = true,
  containerResponsive = false,
  columnOrder = 0,
  label,
  theme,
  repository,
  commits,
  branches,
  branch,
  reverse,
  onSelect,
  onClearSelection,
  selected,
  hasMore,
  onLoadMore,
  frontiers,
  pendingSources,
  topInset,
  baseHead,
  defaultBranch,
  refreshVersion = 0,
  info,
  onVisible,
}: Props) {
  const { language, t } = useI18n();
  const container = useRef<HTMLDivElement>(null),
    canvas = useRef<HTMLCanvasElement>(null),
    branchTooltip = useRef<HTMLDivElement>(null),
    prior = useRef(new Map<string, number>());
  const captureFrontiers = useRef<() => void>(() => {});
  const badgeHits = useRef<BranchBadge[]>([]);
  const pinnedTooltip = useRef(false);
  const [hoveredBadge, setHoveredBadge] = useState<BranchBadge | null>(null);
  const [pathTarget, setPathTarget] = useState<GraphHoverTarget | null>(null);
  const gesture = useRef<GraphPress | null>(null);
  const hoverRef = useRef<GraphHoverTarget | null>(null);
  const hoverExit = useRef<number | undefined>(undefined);
  const [hoverTarget, setHoverTarget] = useState<GraphHoverTarget | null>(null);
  const [canHover, setCanHover] = useState(
    () => window.matchMedia('(any-hover: hover)').matches,
  );
  const [opacity] = useState(() => new GraphOpacity());
  const cancelHoverExit = useCallback(() => {
    window.clearTimeout(hoverExit.current);
    hoverExit.current = undefined;
  }, []);
  const updateHover = useCallback(
    (target: GraphHoverTarget | null) => {
      cancelHoverExit();
      const previous = hoverRef.current;
      if (previous?.kind === target?.kind && previous?.id === target?.id)
        return;
      hoverRef.current = target;
      setHoverTarget(target);
    },
    [cancelHoverExit],
  );
  const deferHoverExit = useCallback(() => {
    if (!hoverRef.current || hoverExit.current !== undefined) return;
    // Bridge the small gaps between targets without flashing the default graph.
    hoverExit.current = window.setTimeout(() => updateHover(null), 100);
  }, [updateHover]);
  useEffect(() => cancelHoverExit, [cancelHoverExit]);
  const branchTooltipId = useId();
  const messageHits = useRef(new Map<string, number>());
  const [view, setView] = useState({
    top: 0,
    left: 0,
    width: containerResponsive ? 0 : window.innerWidth,
    height: window.innerHeight,
  });
  const [documentVisible, setDocumentVisible] = useState(
    () => !document.hidden,
  );
  const pageVisible = active && documentVisible;
  useEffect(() => {
    const update = () => setDocumentVisible(!document.hidden);
    document.addEventListener('visibilitychange', update);
    return () => document.removeEventListener('visibilitychange', update);
  }, []);
  const [paneOnscreen, setPaneOnscreen] = useState(false);
  const observePane =
    containerResponsive && typeof IntersectionObserver !== 'undefined';
  const paintVisible = pageVisible && (!observePane || paneOnscreen);
  useEffect(() => {
    if (!observePane) return;
    const observer = new IntersectionObserver(([entry]) => {
      const { width, height } = entry.intersectionRect;
      setPaneOnscreen(entry.isIntersecting && width > 0 && height > 0);
    });
    observer.observe(container.current!);
    return () => observer.disconnect();
  }, [observePane]);
  // A restored 2D context starts blank and nothing else would repaint it.
  const [contextVersion, setContextVersion] = useState(0);
  useEffect(() => {
    const el = canvas.current!;
    const restored = () => setContextVersion((version) => version + 1);
    el.addEventListener('contextrestored', restored);
    return () => el.removeEventListener('contextrestored', restored);
  }, []);
  const [screenNarrow, setScreenNarrow] = useState(
    () => window.matchMedia('(max-width:800px)').matches,
  );
  useEffect(() => {
    const media = window.matchMedia('(max-width:800px)');
    const update = () => setScreenNarrow(media.matches);
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);
  // Split columns use their measured width with the existing responsive rules.
  const narrow = containerResponsive ? view.width <= 800 : screenNarrow;
  const head = baseHead || branches.find((b) => b.name === branch)?.commit.sha;
  const data = useMemo(() => {
    const heads = new Map(branches.map((ref) => [ref.name, ref.commit.sha]));
    const priorityHeads = priorityBranchNames(
      branches,
      defaultBranch ?? '',
    ).map((name) => (name === branch && head ? head : heads.get(name)!));
    return measuredLayout(commits, prior.current, head, priorityHeads);
  }, [commits, branches, branch, head, defaultBranch]);
  useEffect(() => {
    prior.current = data.lanes;
  }, [data]);
  const tones = useMemo(
    () =>
      graphColors(commits, branches, branch, head, defaultBranch, repository),
    [commits, branches, branch, head, defaultBranch, repository],
  );
  const ordered = useMemo(
    () => (reverse ? [...data.ordered].reverse() : data.ordered),
    [data, reverse],
  );
  const dates = useMemo(
    () => dateMarkers(ordered, data.spine, language),
    [ordered, data.spine, language],
  );
  const padding = topInset;
  const maxLane = useMemo(() => {
    let max = 0;
    for (const lane of data.lanes.values()) max = Math.max(max, lane);
    return max;
  }, [data.lanes]);
  const { spacing, width, branchWidth, showMessages, messageX, messageWidth } =
    graphFrame(view.width, maxLane, narrow);
  // clientWidth rounds fractional columns; an origin on the edge can hit the next column.
  const origin =
    containerResponsive && view.width <= GRAPH_ORIGIN
      ? view.width / 2
      : GRAPH_ORIGIN;
  const positions = useMemo(
    () =>
      new Map(
        ordered.map((c, i) => [
          c.sha,
          {
            x: origin + (data.lanes.get(c.sha) || 0) * spacing,
            y: i * ROW + padding,
          },
        ]),
      ),
    [ordered, data, padding, spacing, origin],
  );
  const visibleDates = useMemo(() => {
    let first = 0,
      end = dates.length;
    while (first < end) {
      const middle = first + Math.floor((end - first) / 2);
      if (positions.get(dates[middle].sha)!.y < view.top) first = middle + 1;
      else end = middle;
    }
    while (
      end < dates.length &&
      positions.get(dates[end].sha)!.y <= view.top + view.height
    )
      end++;
    return dates.slice(first, end);
  }, [dates, positions, view.top, view.height]);
  const pendingActions = useMemo(() => {
    if (!paintVisible || !info) return [];
    const first = Math.max(0, Math.ceil((view.top - 20) / ROW)),
      last = Math.min(
        ordered.length,
        Math.floor((view.top + view.height - 48 - padding) / ROW) + 1,
      ),
      left = container.current?.scrollLeft || 0;
    return ordered.slice(first, last).filter((commit) => {
      const summary = info.get(commit.sha)?.actions,
        point = positions.get(commit.sha)!;
      return (
        summary?.state === 'running' &&
        summary.ratio === null &&
        point.x >= left - 12 &&
        point.x <= left + view.width + 12
      );
    });
  }, [ordered, positions, padding, view, info, paintVisible]);
  const tracks = useMemo(
    () =>
      branchTracks(
        commits,
        branches,
        branch,
        data.spine,
        positions,
        reverse,
        tones,
        data.lanes,
      ),
    [commits, branches, branch, data, positions, reverse, tones],
  );
  const hoverIndex = useMemo(
    () => graphHoverIndex(data.ordered, tracks, tones.paths),
    [data.ordered, tracks, tones.paths],
  );
  const edgesInRows = useMemo(
    () =>
      graphEdgeWindow(
        visibleGraphEdges(ordered, positions, data.spine, reverse),
      ),
    [ordered, positions, data.spine, reverse],
  );
  const edges = useMemo(() => {
    if (!paintVisible) return [];
    // Keep the existing halo for pointer hit testing, including touch. The
    // paint phase uses the narrower stroked-curve window instead.
    return edgesInRows(view.top - ROW, view.top + view.height + ROW).map(
      (edge) => {
        const path = new Path2D();
        const middle = (edge.from.y + edge.to.y) / 2;
        path.moveTo(edge.from.x, edge.from.y);
        path.bezierCurveTo(
          edge.from.x,
          middle,
          edge.to.x,
          middle,
          edge.to.x,
          edge.to.y,
        );
        return {
          ...edge,
          path,
          owner: graphHoverOwner({ kind: 'edge', id: edge.id }, hoverIndex),
        };
      },
    );
  }, [edgesInRows, view.top, view.height, hoverIndex, paintVisible]);
  const selectionFocus = useMemo(
    () =>
      pageVisible && selected
        ? resolveGraphHover({ kind: 'commit', id: selected }, hoverIndex)
        : null,
    [pageVisible, selected, hoverIndex],
  );
  const pathFocus = useMemo(
    () => (pageVisible ? resolveGraphHover(pathTarget, hoverIndex) : null),
    [pageVisible, pathTarget, hoverIndex],
  );
  useLayoutEffect(() => {
    setPathTarget(null);
  }, [active, branch]);
  useLayoutEffect(() => {
    if (pageVisible && pathTarget && !pathFocus) setPathTarget(null);
  }, [pageVisible, pathTarget, pathFocus]);
  const hoverFocus = useMemo(() => {
    if (!canHover || !pageVisible) return null;
    if (
      selectionFocus &&
      hoverTarget &&
      hoverTarget.kind !== 'branch' &&
      graphHoverOwner(hoverTarget, hoverIndex) ===
        hoverIndex.owners.get(selected)
    )
      return selectionFocus;
    return resolveGraphHover(hoverTarget, hoverIndex);
  }, [
    canHover,
    pageVisible,
    hoverTarget,
    hoverIndex,
    selected,
    selectionFocus,
  ]);
  const focus = hoverFocus || selectionFocus || pathFocus;
  const opacityIndex = useMemo(
    () => ({
      nodes: hoverIndex.commits,
      edges: tones.edges,
      branches: hoverIndex.heads,
    }),
    [hoverIndex, tones.edges],
  );
  useEffect(() => {
    const media = window.matchMedia('(any-hover: hover)');
    const update = () => setCanHover(media.matches);
    const clear = () => {
      updateHover(null);
      setHoveredBadge(null);
    };
    update();
    media.addEventListener('change', update);
    window.addEventListener('blur', clear);
    return () => {
      media.removeEventListener('change', update);
      window.removeEventListener('blur', clear);
    };
  }, [updateHover]);
  useLayoutEffect(() => {
    if (!canHover || !pageVisible || (hoverTarget && !hoverFocus))
      updateHover(null);
    if (!pageVisible) pinnedTooltip.current = false;
    if ((!canHover && !pinnedTooltip.current) || !pageVisible)
      setHoveredBadge(null);
  }, [canHover, pageVisible, hoverTarget, hoverFocus, updateHover]);
  useLayoutEffect(() => {
    updateHover(null);
  }, [
    columnOrder,
    view.width,
    view.height,
    reverse,
    branch,
    theme,
    updateHover,
  ]);
  useLayoutEffect(() => {
    pinnedTooltip.current = false;
    setHoveredBadge(null);
    if (canvas.current) {
      canvas.current.title = '';
      canvas.current.style.cursor = 'default';
    }
  }, [tracks, view, pageVisible, theme, columnOrder]);
  useLayoutEffect(() => {
    const tooltip = branchTooltip.current,
      graph = container.current;
    if (!hoveredBadge || !tooltip || !graph) return;
    const viewport = window.visualViewport,
      left = viewport?.offsetLeft || 0,
      top = viewport?.offsetTop || 0,
      width = viewport?.width || window.innerWidth,
      height = viewport?.height || window.innerHeight;
    tooltip.style.maxWidth = `${Math.max(0, Math.min(360, width - 16))}px`;
    const size = tooltip.getBoundingClientRect(),
      bounds = graph.getBoundingClientRect(),
      badgeX = bounds.left + hoveredBadge.x - graph.scrollLeft,
      badgeY = bounds.top + hoveredBadge.y - graph.scrollTop,
      below = badgeY + hoveredBadge.height + 6,
      y =
        below + size.height <= top + height - 8
          ? below
          : badgeY - size.height - 6;
    tooltip.style.left = `${Math.max(left + 8, Math.min(badgeX, left + width - size.width - 8))}px`;
    tooltip.style.top = `${Math.max(top + 8, Math.min(y, top + height - size.height - 8))}px`;
  }, [hoveredBadge]);
  const showingBranchTooltip = hoveredBadge !== null;
  useEffect(() => {
    if (!showingBranchTooltip) return;
    const hide = () => {
      pinnedTooltip.current = false;
      setHoveredBadge(null);
    };
    const dismiss = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      hide();
    };
    document.addEventListener('pointerdown', hide);
    document.addEventListener('scroll', hide, true);
    window.addEventListener('keydown', dismiss, true);
    window.addEventListener('blur', hide);
    window.visualViewport?.addEventListener('resize', hide);
    window.visualViewport?.addEventListener('scroll', hide);
    return () => {
      document.removeEventListener('pointerdown', hide);
      document.removeEventListener('scroll', hide, true);
      window.removeEventListener('keydown', dismiss, true);
      window.removeEventListener('blur', hide);
      window.visualViewport?.removeEventListener('resize', hide);
      window.visualViewport?.removeEventListener('scroll', hide);
    };
  }, [showingBranchTooltip]);
  const badgeHeight = narrow ? 18 : 20,
    badgeGap = 2;
  const badgeBottom = useMemo(
    () => branchLabelContentBottom(tracks, badgeHeight, badgeGap),
    [tracks, badgeHeight, badgeGap],
  );
  const height = Math.max(
    view.height,
    ordered.length * ROW + padding + 80,
    badgeBottom + 80,
  );
  const displayNames = useMemo(
    () => branchDisplayNames(branches.map((ref) => ref.name)),
    [branches],
  );
  const lastOrder = useRef<string[]>([]),
    scrollTop = useRef(0),
    lastRefresh = useRef(refreshVersion),
    followingLatest = useRef<number | null>(null),
    followingFrame = useRef<number | null>(null);
  const cancelFollowFrame = () => {
    if (followingFrame.current !== null) {
      cancelAnimationFrame(followingFrame.current);
      followingFrame.current = null;
    }
  };
  const stopFollowing = () => {
    const el = container.current;
    cancelFollowFrame();
    if (followingLatest.current !== null && el) {
      followingLatest.current = null;
      el.scrollTo({ top: el.scrollTop, behavior: 'auto' });
      scrollTop.current = el.scrollTop;
      captureFrontiers.current();
    }
  };
  useLayoutEffect(() => {
    cancelFollowFrame();
    if (!pageVisible) return;
    const el = container.current!,
      after = ordered.map((c) => c.sha);
    const top =
      followingLatest.current !== null ? el.scrollTop : scrollTop.current;
    const next =
      followingLatest.current !== null
        ? reverse
          ? Math.max(0, after.length * ROW + padding + 80 - el.clientHeight)
          : 0
        : scrollPosition(
            lastOrder.current,
            after,
            top,
            el.clientHeight,
            padding,
            reverse,
            lastRefresh.current !== refreshVersion,
          );
    const anchor = scrollAnchor(
      lastOrder.current,
      after,
      top,
      el.clientHeight,
      padding,
    );
    if (
      lastOrder.current.length &&
      next !== anchor &&
      pageVisible &&
      !window.matchMedia('(prefers-reduced-motion:reduce)').matches
    ) {
      if (anchor !== el.scrollTop) el.scrollTop = anchor;
      const from = el.scrollTop;
      followingLatest.current = from === next ? null : next;
      setView((v) => (v.top === from ? v : { ...v, top: from }));
      if (followingLatest.current !== null) {
        const started = performance.now();
        const move = (now: number) => {
          followingFrame.current = null;
          const target = followingLatest.current;
          if (target === null) return;
          const progress = Math.min(1, (now - started) / 240);
          el.scrollTop = from + (target - from) * (1 - (1 - progress) ** 3);
          const top = el.scrollTop;
          scrollTop.current = top;
          setView((v) => (v.top === top ? v : { ...v, top }));
          if (progress < 1 && top !== target)
            followingFrame.current = requestAnimationFrame(move);
          else followingLatest.current = null;
        };
        followingFrame.current = requestAnimationFrame(move);
      } else el.scrollTo({ top: next, behavior: 'auto' });
    } else {
      followingLatest.current = null;
      el.scrollTo({ top: next, behavior: 'auto' });
      setView((v) =>
        v.top === el.scrollTop ? v : { ...v, top: el.scrollTop },
      );
    }
    scrollTop.current = el.scrollTop;
    lastOrder.current = after;
    lastRefresh.current = refreshVersion;
    return cancelFollowFrame;
  }, [ordered, padding, reverse, refreshVersion, pageVisible]);
  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion:reduce)');
    const update = () => {
      const el = container.current;
      if (media.matches && followingLatest.current !== null && el) {
        cancelFollowFrame();
        const top = followingLatest.current;
        followingLatest.current = null;
        el.scrollTo({ top, behavior: 'auto' });
        scrollTop.current = el.scrollTop;
        setView((v) => ({ ...v, top: el.scrollTop }));
      }
    };
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);
  useLayoutEffect(() => {
    const el = container.current!;
    const update = () => {
      const { clientWidth: width, clientHeight: height } = el;
      setView((v) =>
        v.width === width && v.height === height ? v : { ...v, width, height },
      );
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, [containerResponsive]);
  useLayoutEffect(() => {
    container.current!.scrollLeft = 0;
  }, [width, narrow]);
  useEffect(() => {
    if (!onVisible || !paintVisible || view.width <= 0 || view.height <= 0)
      return;
    const first = Math.max(0, Math.ceil((view.top - padding - 12) / ROW)),
      last = Math.max(
        first,
        Math.floor((view.top + view.height - padding + 12) / ROW) + 1,
      );
    const el = container.current!;
    onVisible(
      ordered
        .slice(first, last)
        .filter((c) => {
          const x = positions.get(c.sha)!.x;
          return (
            x >= el.scrollLeft - 20 && x <= el.scrollLeft + view.width + 20
          );
        })
        .map((c) => c.sha),
    );
  }, [ordered, positions, padding, view, onVisible, paintVisible]);
  const icons = (sha: string, x: number) =>
    commitVersionIcons(info?.get(sha), x);
  useLayoutEffect(() => {
    captureFrontiers.current = () => {
      if (!hasMore || !pageVisible || followingLatest.current !== null) return;
      const el = container.current!;
      const ready = visibleHistorySources(
        frontiers,
        positions,
        {
          left: el.scrollLeft,
          top: el.scrollTop,
          width: el.clientWidth,
          height: el.clientHeight - 48,
          inset: Math.max(0, padding - 20),
        },
        pendingSources,
      );
      if (ready.length) onLoadMore(ready);
    };
    // A predecessor page can leave another gap above this viewport. Re-evaluate
    // after layout and queue cleanup so that path continues without another scroll.
    captureFrontiers.current();
  }, [
    positions,
    frontiers,
    pendingSources,
    padding,
    hasMore,
    onLoadMore,
    view.width,
    view.height,
    pageVisible,
  ]);
  useEffect(() => {
    if (!paintVisible || view.width <= 0 || view.height <= 0) return;
    const ctx = canvas.current!.getContext('2d')!;
    const dpr = window.devicePixelRatio || 1;
    const pixelWidth = Math.floor(width * dpr),
      pixelHeight = Math.floor(view.height * dpr);
    if (canvas.current!.width !== pixelWidth)
      canvas.current!.width = pixelWidth;
    if (canvas.current!.height !== pixelHeight)
      canvas.current!.height = pixelHeight;
    opacity.setTarget(focus, opacityIndex, performance.now());
    const rings = container.current!.querySelectorAll<HTMLElement>(
      '.actions-pending-ring',
    );
    const drawing = {
      dpr,
      width,
      view,
      padding,
      ordered,
      positions,
      dates: visibleDates,
      edges,
      tones,
      tracks,
      selected,
      info,
      theme,
      narrow,
      showMessages,
      messageX,
      messageWidth,
      branchWidth,
      badgeHeight,
      badgeGap,
      displayNames,
      language,
    };
    let frame: number | undefined;
    const draw = (now: number) => {
      const started = debug.startTime();
      const alpha = (kind: keyof GraphHoverFocus, id: string) =>
        opacity.value(kind, id, now);
      const painted = drawGraphCanvas(
        ctx,
        container.current!,
        drawing,
        alpha,
        started !== undefined,
      );
      badgeHits.current = painted.badges;
      messageHits.current = painted.messages;
      if (started !== undefined)
        debug.render(started, commits, {
          loaded: commits.length,
          visible: painted.visible,
          drawn: painted.drawn,
          branches: branches.length,
          lanes: maxLane + 1,
        });
      for (const ring of rings) {
        ring.style.opacity = String(alpha('nodes', ring.dataset.commit!));
      }
      if (opacity.active(now)) frame = requestAnimationFrame(draw);
    };
    draw(performance.now());
    return () => {
      if (frame !== undefined) cancelAnimationFrame(frame);
    };
  }, [
    theme,
    visibleDates,
    language,
    tones,
    tracks,
    padding,
    data,
    ordered,
    positions,
    branches,
    origin,
    width,
    view,
    selected,
    narrow,
    branchWidth,
    badgeHeight,
    showMessages,
    messageX,
    messageWidth,
    reverse,
    info,
    displayNames,
    paintVisible,
    contextVersion,
    focus,
    opacity,
    opacityIndex,
    edges,
  ]);
  function edgeAt(clientX: number, clientY: number, radius = 5) {
    const el = container.current!,
      rect = el.getBoundingClientRect(),
      x = clientX - rect.left + el.scrollLeft,
      y = clientY - rect.top + el.scrollTop;
    const ctx = canvas.current!.getContext('2d')!;
    const hits: { edge: (typeof edges)[number]; distance: number }[] = [];
    ctx.save();
    // Paths and pointer coordinates are in graph CSS pixels, independent of DPR.
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.setLineDash([]);
    ctx.lineCap = 'round';
    for (const edge of edges) {
      if (
        !edge.owner ||
        x < Math.min(edge.from.x, edge.to.x) - radius ||
        x > Math.max(edge.from.x, edge.to.x) + radius ||
        y < Math.min(edge.from.y, edge.to.y) - radius ||
        y > Math.max(edge.from.y, edge.to.y) + radius
      )
        continue;
      ctx.lineWidth = radius * 2;
      if (!ctx.isPointInStroke(edge.path, x, y)) continue;
      let low = 0,
        high = radius * 2;
      for (let i = 0; i < 5; i++) {
        ctx.lineWidth = (low + high) / 2;
        if (ctx.isPointInStroke(edge.path, x, y)) high = ctx.lineWidth;
        else low = ctx.lineWidth;
      }
      hits.push({ edge, distance: high / 2 });
    }
    ctx.restore();
    if (!hits.length) return;
    const distance = Math.min(...hits.map((hit) => hit.distance));
    const nearest = hits.filter((hit) => hit.distance <= distance + 0.5);
    const current =
      graphHoverOwner(hoverRef.current || pathTarget, hoverIndex) ||
      hoverIndex.owners.get(selected);
    const inMerge = current?.startsWith('edge:');
    const retainedFocus = hoverRef.current
      ? resolveGraphHover(hoverRef.current, hoverIndex)
      : pathFocus || selectionFocus;
    const identity = (hit: (typeof hits)[number]) =>
      retainedFocus?.edges.has(hit.edge.id) ? current : hit.edge.owner;
    const preferred = nearest.filter((hit) => identity(hit) === current);
    const candidates = preferred.length ? preferred : nearest;
    // At an indistinguishable crossing, keep an existing flow or wait for clarity.
    if (new Set(candidates.map(identity)).size !== 1) return;
    if (inMerge && identity(candidates[0]) === current)
      return (hoverRef.current || pathTarget)!;
    return { kind: 'edge', id: candidates[0].edge.id } as const;
  }
  function badgeAt(clientX: number, clientY: number) {
    const el = container.current!,
      rect = el.getBoundingClientRect(),
      x = clientX - rect.left + el.scrollLeft,
      y = clientY - rect.top + el.scrollTop;
    const commit = ordered[Math.round((y - padding) / ROW)],
      point = commit && positions.get(commit.sha);
    if (point && Math.hypot(x - point.x, y - point.y) <= 12) return;
    return badgeHits.current.find(
      (label) =>
        x >= label.x &&
        x <= label.x + label.width &&
        y >= label.y &&
        y <= label.y + label.height,
    );
  }
  function pick(
    clientX: number,
    clientY: number,
    forHover = false,
    includeIcons = !forHover,
  ) {
    const el = container.current!,
      rect = el.getBoundingClientRect();
    const x = clientX - rect.left + el.scrollLeft,
      y = clientY - rect.top + el.scrollTop;
    const c = ordered[Math.round((y - padding) / ROW)];
    if (!c) return;
    const p = positions.get(c.sha)!;
    return Math.abs(y - p.y) <= 22 &&
      ((forHover
        ? Math.hypot(x - p.x, y - p.y) <= 12
        : Math.abs(x - p.x) <= 22) ||
        (includeIcons &&
          icons(c.sha, p.x).some((icon) => Math.abs(x - icon.x) <= 9)) ||
        (showMessages &&
          x >= messageX &&
          x <= messageX + (messageHits.current.get(c.sha) || 0)))
      ? c
      : undefined;
  }
  return (
    <div
      className="graph-scroll fit-width"
      ref={container}
      tabIndex={0}
      aria-label={label || t('graph.region')}
      onWheelCapture={stopFollowing}
      onTouchStartCapture={stopFollowing}
      onPointerDownCapture={(event) => {
        gesture.current = new GraphPress(
          event.clientX,
          event.clientY,
          performance.now(),
          event.pointerType === 'touch',
        );
        cancelHoverExit();
        pinnedTooltip.current = false;
        setHoveredBadge(null);
        if (event.pointerType === 'touch') updateHover(null);
        stopFollowing();
      }}
      onPointerMoveCapture={(event) => {
        gesture.current?.move(event.clientX, event.clientY);
      }}
      onPointerCancelCapture={() => {
        gesture.current?.cancel();
      }}
      onKeyDownCapture={(event) => {
        if (event.key === 'Escape' && pathTarget) {
          event.stopPropagation();
          setPathTarget(null);
          updateHover(null);
        }
        if (
          [
            'ArrowUp',
            'ArrowDown',
            'PageUp',
            'PageDown',
            'Home',
            'End',
            ' ',
          ].includes(event.key)
        )
          stopFollowing();
      }}
      onScroll={(e) => {
        setHoveredBadge(null);
        updateHover(null);
        if (canvas.current) {
          canvas.current.title = '';
          canvas.current.style.cursor = 'default';
        }
        const { scrollTop: top, scrollLeft: left } = e.currentTarget;
        scrollTop.current = top;
        if (followingLatest.current !== null && top === followingLatest.current)
          followingLatest.current = null;
        captureFrontiers.current();
        setView((v) =>
          v.top === top && v.left === left ? v : { ...v, top, left },
        );
      }}
    >
      <div style={{ height, width: '100%', position: 'relative' }}>
        <canvas
          aria-label={
            showMessages ? t('graph.historyWithMessages') : t('graph.history')
          }
          aria-describedby={hoveredBadge ? branchTooltipId : undefined}
          ref={canvas}
          style={{
            position: 'sticky',
            top: 0,
            width: '100%',
            height: view.height,
            display: 'block',
          }}
          onClick={(e) => {
            const start = gesture.current;
            gesture.current = null;
            if (start && !start.acceptsClick(performance.now())) return;
            const badge = badgeAt(e.clientX, e.clientY);
            let commit = badge
              ? undefined
              : pick(e.clientX, e.clientY, true, true);
            const target: GraphHoverTarget | null = badge
              ? { kind: 'branch', id: badge.name }
              : commit
                ? null
                : (edgeAt(e.clientX, e.clientY, start?.radius ?? 5) ?? null);
            if (!badge && !commit && !target)
              commit = pick(e.clientX, e.clientY);
            updateHover(null);
            pinnedTooltip.current = !!badge && badge.text !== badge.name;
            setHoveredBadge(pinnedTooltip.current ? badge! : null);
            setPathTarget(target);
            if (commit) onSelect(commit);
            else {
              onClearSelection();
              if (target) container.current?.focus({ preventScroll: true });
            }
          }}
          onPointerLeave={(e) => {
            if (!pinnedTooltip.current) setHoveredBadge(null);
            updateHover(null);
            e.currentTarget.title = '';
            e.currentTarget.style.cursor = 'default';
          }}
          onPointerMove={(e) => {
            e.currentTarget.style.cursor = 'default';
            if (e.pointerType === 'touch' || e.buttons) {
              updateHover(null);
              setHoveredBadge(null);
              e.currentTarget.title = '';
              return;
            }
            const badge = badgeAt(e.clientX, e.clientY);
            if (badge) {
              e.currentTarget.style.cursor = 'pointer';
              updateHover(canHover ? { kind: 'branch', id: badge.name } : null);
              e.currentTarget.title = '';
              if (pinnedTooltip.current) return;
              if (badge.text === badge.name) setHoveredBadge(null);
              else
                setHoveredBadge((previous) =>
                  previous?.name === badge.name &&
                  previous.x === badge.x &&
                  previous.y === badge.y &&
                  previous.width === badge.width &&
                  previous.height === badge.height &&
                  previous.text === badge.text
                    ? previous
                    : badge,
                );
              return;
            }
            if (!pinnedTooltip.current) setHoveredBadge(null);
            const hoverCommit = canHover && pick(e.clientX, e.clientY, true);
            if (hoverCommit) {
              e.currentTarget.style.cursor = 'pointer';
              updateHover({ kind: 'commit', id: hoverCommit.sha });
            } else {
              const edge = canHover && edgeAt(e.clientX, e.clientY);
              if (edge) {
                e.currentTarget.style.cursor = 'pointer';
                updateHover(edge);
                e.currentTarget.title = '';
                return;
              }
              deferHoverExit();
            }
            const c = pick(e.clientX, e.clientY);
            if (!c) {
              e.currentTarget.title = '';
              return;
            }
            e.currentTarget.style.cursor = 'pointer';
            const extra = info?.get(c.sha),
              p = positions.get(c.sha)!,
              el = container.current!,
              x = e.clientX - el.getBoundingClientRect().left + el.scrollLeft;
            const icon = icons(c.sha, p.x).find(
              (icon) => Math.abs(x - icon.x) <= 9,
            );
            e.currentTarget.title = [
              `${c.sha.slice(0, 7)} · ${emojify(c.commit.message.split('\n')[0])}`,
              icon?.title,
              extra?.actions &&
              ['running', 'queued'].includes(extra.actions.state)
                ? actionText(extra.actions.state, language)
                : '',
              extra?.actions &&
              ['running', 'queued'].includes(extra.actions.state) &&
              extra.actions.ratio !== null &&
              extra.actions.total !== null
                ? t('graph.jobsRatio', {
                    done: formatNumber(language, extra.actions.done ?? 0),
                    total: formatNumber(language, extra.actions.total),
                  })
                : '',
              ...(extra?.runs || []).map((run) =>
                [
                  run.name || t('graph.workflow'),
                  runStatus(run, language).label,
                  t('graph.elapsedAttempt', {
                    duration: runElapsed(run, Date.now(), language) || '—',
                    attempt: formatNumber(language, attempt(run)),
                  }),
                ].join(' · '),
              ),
            ]
              .filter(Boolean)
              .join('\n');
          }}
        />
        {pendingActions.map((commit) => {
          const point = positions.get(commit.sha)!,
            radius = commit.sha === selected ? 10.5 : 7.5;
          return (
            <span
              key={commit.sha}
              className="actions-pending-ring"
              data-commit={commit.sha}
              role="img"
              aria-label={t('graph.pendingActions')}
              style={{
                opacity: opacity.value('nodes', commit.sha, performance.now()),
                left: point.x - radius - 1,
                top: point.y - radius - 1,
                width: radius * 2 + 2,
                height: radius * 2 + 2,
              }}
            />
          );
        })}
      </div>
      {hoveredBadge && (
        <div
          id={branchTooltipId}
          ref={branchTooltip}
          className="branch-tooltip"
          role="tooltip"
        >
          {hoveredBadge.name}
        </div>
      )}
    </div>
  );
}
