import { ROW, type Commit, type HistoryFrontier } from '../shared/model';
import type { CommitInfo } from '../shared/github/CommitInfo';
export const GRAPH_ORIGIN = 48,
  LANE_SPACING = 34;

export function visibleGraphEdges(
  commits: readonly Commit[],
  positions: ReadonlyMap<string, { x: number; y: number }>,
  spine: ReadonlySet<string>,
  reverse: boolean,
  top = -Infinity,
  bottom = Infinity,
) {
  const edges = [];
  for (const commit of commits) {
    const from = positions.get(commit.sha);
    if (!from) continue;
    for (const [index, parent] of commit.parents.entries()) {
      const loaded = positions.get(parent.sha);
      const primary = spine.has(commit.sha) && index === 0;
      const to = loaded || {
        x: from.x,
        y: from.y + (reverse ? -ROW / 2 : ROW / 2),
      };
      if (
        Math.max(from.y, to.y) < top - ROW ||
        Math.min(from.y, to.y) > bottom + ROW
      )
        continue;
      edges.push({
        id: `${commit.sha}:${parent.sha}`,
        from,
        to,
        primary,
        dashed: !loaded,
      });
    }
  }
  return edges;
}

export function commitVersionIcons(
  info: Pick<CommitInfo, 'tags' | 'releases' | 'deployments'> | undefined,
  x: number,
) {
  if (info?.deployments.length)
    return [
      { text: '✅', x: x - 20, title: 'Production deployment succeeded' },
    ];
  if (info?.releases.length)
    return [
      {
        text: '🚀',
        x: x - 20,
        title: info.releases
          .map((release) => release.name || release.tag_name)
          .join(' · '),
      },
    ];
  if (info?.tags.length)
    return [
      {
        text: '🏷️',
        x: x - 20,
        title: info.tags.map((tag) => tag.name).join(' · '),
      },
    ];
  return [];
}
export function visibleHistorySources(
  frontiers: readonly HistoryFrontier[],
  positions: ReadonlyMap<string, { x: number; y: number }>,
  view: {
    left: number;
    top: number;
    width: number;
    height: number;
    inset: number;
  },
  pending: readonly string[] = [],
) {
  if (view.width <= 0 || view.height <= view.inset) return [];
  const sources = new Set<string>(),
    excluded = new Set(pending);
  // Earlier gaps can still feed lanes in this viewport. Keep following their
  // successor pages after layout changes until the boundary moves below it.
  const bottom = view.top + view.height;
  for (const frontier of frontiers) {
    const point = positions.get(frontier.sha);
    if (
      !point ||
      point.x < view.left ||
      point.x > view.left + view.width ||
      point.y > bottom
    )
      continue;
    for (const source of frontier.sources)
      if (!excluded.has(source)) sources.add(source);
  }
  return [...sources];
}
export function graphFrame(
  viewWidth: number,
  maxLane: number,
  narrow: boolean,
) {
  const naturalWidth = GRAPH_ORIGIN + maxLane * LANE_SPACING + 76;
  const laneSpacing = (available: number) =>
    maxLane > 0
      ? Math.min(
          LANE_SPACING,
          Math.max(0, available - GRAPH_ORIGIN - 18) / maxLane,
        )
      : LANE_SPACING;
  const gap = narrow ? 12 : 16,
    compactWidth = Math.min(viewWidth / 2, naturalWidth);
  // Keep narrow lanes at least 12px apart before reserving space for messages.
  const showMessages = !narrow || laneSpacing(compactWidth) >= 12;
  const branchWidth = showMessages ? compactWidth : viewWidth,
    messageX = showMessages ? branchWidth + gap : viewWidth;
  return {
    spacing: laneSpacing(branchWidth),
    width: viewWidth,
    branchWidth,
    showMessages,
    messageX,
    messageWidth: showMessages
      ? Math.min(viewWidth / 2, Math.max(0, viewWidth - messageX - gap))
      : 0,
  };
}
export function branchDisplayNames(names: readonly string[]) {
  const unique = [...new Set(names)],
    counts = new Map<string, number>();
  for (const name of unique) {
    const parts = name.split('/');
    for (let start = 0; start < parts.length; start++) {
      const suffix = parts.slice(start).join('/');
      counts.set(suffix, (counts.get(suffix) || 0) + 1);
    }
  }
  return new Map(
    unique.map((name) => {
      const parts = name.split('/');
      let short = name;
      for (let start = parts.length - 1; start >= 0; start--) {
        const suffix = parts.slice(start).join('/');
        if (counts.get(suffix) === 1) {
          short = suffix;
          break;
        }
      }
      return [name, short];
    }),
  );
}
export function branchLabelText(
  name: string,
  display: ReadonlyMap<string, string>,
  limit: number,
) {
  const letters = Array.from(display.get(name) || name),
    available = Math.max(1, limit);
  if (letters.length <= available) return letters.join('');
  return letters.slice(0, available - 1).join('') + '…';
}
