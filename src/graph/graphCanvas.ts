import type { Language } from '../shared/i18n/language';
import { translate } from '../shared/i18n/messages';
import { ROW, type Commit } from '../shared/model';
import type { CommitInfo } from '../shared/github/CommitInfo';
import type { GraphColors } from './graphColors';
import type { GraphHoverFocus } from './graphHover';
import { GRAPH_COLOR_COUNT } from './graphPalette';
import { emojify } from '../shared/emoji';
import {
  visibleBranchLabels,
  type BranchTrack,
  type Point,
} from './branchLabels';
import {
  branchLabelText,
  commitVersionIcons,
  type visibleGraphEdges,
} from './graphView';
import type { DateMarker } from './dateMarkers';
import { edgeCrossesWindow } from './graphEdgeWindow';

export type BranchBadge = Point & {
  width: number;
  height: number;
  text: string;
  name: string;
};

type GraphCanvasEdge = ReturnType<typeof visibleGraphEdges>[number] & {
  path: Path2D;
};

type GraphCanvasFrame = {
  dpr: number;
  width: number;
  view: { top: number; width: number; height: number };
  padding: number;
  ordered: readonly Commit[];
  positions: ReadonlyMap<string, Point>;
  dates: readonly DateMarker[];
  edges: readonly GraphCanvasEdge[];
  tones: GraphColors;
  tracks: BranchTrack[];
  selected: string;
  info?: ReadonlyMap<string, CommitInfo>;
  theme: string;
  narrow: boolean;
  showMessages: boolean;
  messageX: number;
  messageWidth: number;
  branchWidth: number;
  badgeHeight: number;
  badgeGap: number;
  displayNames: ReadonlyMap<string, string>;
  language?: Language;
};

// Draw one frame and return the exact painted bounds used by pointer hit testing.
// React keeps selection, animation scheduling and request lifetimes in Graph.
export function drawGraphCanvas(
  ctx: CanvasRenderingContext2D,
  container: HTMLElement,
  frame: GraphCanvasFrame,
  alpha: (kind: keyof GraphHoverFocus, id: string) => number,
  measure: boolean,
) {
  const {
    dpr,
    width,
    view,
    padding,
    ordered,
    positions,
    dates,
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
    language = 'en',
  } = frame;
  let drawn = 0,
    visible = 0;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, view.height);
  ctx.translate(0, -view.top);
  const style = getComputedStyle(container);
  const text = style.getPropertyValue('--text'),
    surface = style.getPropertyValue('--surface');
  const colors = Array.from({ length: GRAPH_COLOR_COUNT }, (_, i) =>
    style.getPropertyValue(`--graph-${i}`).trim(),
  );
  const muted = style.getPropertyValue('--muted').trim();
  const left = container.scrollLeft;
  const fitMessage = (value: string) => {
    if (ctx.measureText(value).width <= messageWidth) return value;
    const letters = Array.from(value);
    let low = 0,
      high = letters.length;
    while (low < high) {
      const middle = Math.ceil((low + high) / 2);
      if (
        ctx.measureText(letters.slice(0, middle).join('') + '…').width <=
        messageWidth
      )
        low = middle;
      else high = middle - 1;
    }
    return letters.slice(0, low).join('') + '…';
  };
  ctx.save();
  ctx.textBaseline = 'bottom';
  ctx.textAlign = 'left';
  const dateWidth = Math.max(
      0,
      Math.min(view.width, showMessages ? messageX - left - 8 : Infinity),
    ),
    datePad = Math.min(3, dateWidth / 8),
    dateX = left + Math.min(4, dateWidth / 4),
    dateAvailable = Math.max(0, dateWidth - (dateX - left) - datePad * 2);
  for (const marker of dates) {
    const p = positions.get(marker.sha);
    if (!p) continue;
    const y = p.y;
    if (y < view.top || y > view.top + view.height) continue;
    const major = marker.kind === 'month';
    ctx.font = `${major ? 11 : 10}px system-ui`;
    ctx.globalAlpha = major ? 1 : 0.45;
    ctx.strokeStyle = style.getPropertyValue('--month-line');
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(left, y + 0.5);
    ctx.lineTo(left + view.width, y + 0.5);
    ctx.stroke();
    const labelWidth = Math.min(
      ctx.measureText(marker.label).width,
      dateAvailable,
    );
    if (labelWidth <= 0) continue;
    ctx.globalAlpha = 1;
    ctx.fillStyle = style.getPropertyValue('--bg');
    ctx.fillRect(dateX - datePad, y - 13, labelWidth + datePad * 2, 15);
    ctx.fillStyle = style.getPropertyValue('--muted');
    ctx.globalAlpha = major ? 1 : 0.65;
    // Keep complete Locale labels left of messages, including narrow columns.
    ctx.fillText(marker.label, dateX, y + 1, labelWidth);
  }
  ctx.restore();
  const bottom = view.top + view.height,
    right = Math.min(width, left + view.width);
  for (const edge of edges) {
    const lineWidth = edge.primary ? 2.5 : 1.6,
      margin = lineWidth / 2 + 1 / dpr;
    if (
      right <= left ||
      !edgeCrossesWindow(
        edge,
        left - margin,
        view.top - margin,
        right + margin,
        bottom + margin,
      )
    )
      continue;
    ctx.globalAlpha = (edge.primary ? 0.95 : 0.65) * alpha('edges', edge.id);
    ctx.strokeStyle = colors[(tones.edges.get(edge.id) || 0) % colors.length];
    ctx.lineWidth = lineWidth;
    ctx.setLineDash(edge.dashed ? [4, 4] : []);
    ctx.stroke(edge.path);
  }
  ctx.setLineDash([]);
  const messageWidths = new Map<string, number>();
  const first = Math.max(0, Math.ceil((view.top - padding - ROW) / ROW)),
    last = Math.min(
      ordered.length - 1,
      Math.floor((bottom - padding + ROW) / ROW),
    );
  for (let row = first; row <= last; row++) {
    const c = ordered[row],
      p = positions.get(c.sha)!;
    if (measure) {
      drawn++;
      if (
        p.x >= left &&
        p.x <= left + view.width &&
        p.y >= view.top + Math.max(0, padding - 20) &&
        p.y <= view.top + view.height - 48
      )
        visible++;
    }
    const opacity = alpha('nodes', c.sha);
    ctx.globalAlpha = opacity;
    ctx.fillStyle = colors[(tones.nodes.get(c.sha) || 0) % colors.length];
    ctx.beginPath();
    ctx.arc(p.x, p.y, c.sha === selected ? 7 : 4.5, 0, Math.PI * 2);
    ctx.fill();
    if (c.parents.length > 1) {
      ctx.strokeStyle = text;
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    const extra = info?.get(c.sha);
    if (extra?.actions) {
      const summary = extra.actions,
        radius = c.sha === selected ? 10.5 : 7.5;
      ctx.strokeStyle = style
        .getPropertyValue(`--action-${summary.state}`)
        .trim();
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
      ctx.globalAlpha =
        opacity *
        (summary.state === 'running'
          ? 0.25
          : summary.state === 'queued' ||
              summary.state === 'cancelled' ||
              summary.state === 'skipped'
            ? 0.4
            : 1);
      ctx.stroke();
      ctx.globalAlpha = opacity;
      if (summary.state === 'running' && summary.ratio !== null) {
        ctx.beginPath();
        ctx.arc(
          p.x,
          p.y,
          radius,
          -Math.PI / 2,
          -Math.PI / 2 + Math.PI * 2 * summary.ratio,
        );
        ctx.stroke();
      }
    }
    ctx.globalAlpha = opacity;
    ctx.font = '13px system-ui';
    ctx.textAlign = 'center';
    for (const icon of commitVersionIcons(info?.get(c.sha), p.x))
      ctx.fillText(icon.text, icon.x, p.y + 4);
    ctx.textAlign = 'left';
    ctx.fillStyle = text;
    ctx.globalAlpha = alpha('nodes', c.sha);
    if (showMessages) {
      ctx.font = `${narrow ? 12 : 13}px system-ui`;
      const message = fitMessage(emojify(c.commit.message.split('\n')[0]));
      ctx.fillText(message, messageX, p.y + (narrow ? 4 : -3));
      messageWidths.set(c.sha, ctx.measureText(message).width);
    }
    if (!narrow) {
      ctx.globalAlpha = 0.5 * alpha('nodes', c.sha);
      ctx.font = '11px monospace, system-ui, sans-serif';
      const meta = fitMessage(
        `${c.sha.slice(0, 7)}  ${c.commit.author?.name || translate(language, 'graph.unknownAuthor')}`,
      );
      ctx.fillText(meta, messageX, p.y + 9);
      messageWidths.set(
        c.sha,
        Math.max(messageWidths.get(c.sha) || 0, ctx.measureText(meta).width),
      );
    }
  }
  ctx.globalAlpha = 1;
  ctx.font = `${narrow ? 10 : 11}px system-ui`;
  const labelRight = Math.min(
      left + view.width - 8,
      showMessages ? messageX - 8 : Infinity,
    ),
    maxTextWidth =
      Math.min(
        narrow ? Math.min(116, view.width * 0.36) : 190,
        branchWidth - 16,
      ) - 12,
    cache = new Map<string, { text: string; width: number }>();
  const badge = (name: string) => {
    const old = cache.get(name);
    if (old) return old;
    let text = '…';
    for (let limit = narrow ? 18 : 28; limit >= 1; limit--) {
      text = branchLabelText(name, displayNames, limit);
      if (ctx.measureText(text).width <= maxTextWidth) break;
    }
    const value = { text, width: ctx.measureText(text).width + 12 };
    cache.set(name, value);
    return value;
  };
  const hits: BranchBadge[] = [];
  ctx.save();
  ctx.beginPath();
  ctx.rect(
    left,
    view.top + padding - 20,
    Math.max(0, labelRight - left),
    Math.max(0, view.height - padding - 28),
  );
  ctx.clip();
  for (const label of visibleBranchLabels(
    tracks,
    view.top + padding - 20,
    view.top + view.height - 48,
    left,
    labelRight + 8,
    (names) => Math.max(...names.map((name) => badge(name).width)),
    badgeHeight,
    badgeGap,
  )) {
    const x = label.boxX!,
      y = label.boxY!;
    if (label.names.length > 1) {
      ctx.strokeStyle = muted;
      ctx.globalAlpha =
        0.4 * Math.max(...label.names.map((name) => alpha('branches', name)));
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x - 3, y + badgeHeight / 2);
      ctx.lineTo(x - 3, y + label.boxHeight! - badgeHeight / 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    label.names.forEach((ref, index) => {
      const { text: name, width: boxWidth } = badge(ref),
        rowY = y + index * (badgeHeight + badgeGap),
        opacity = alpha('branches', ref);
      const color =
        colors[tones.branches.get(ref) ?? label.lane % GRAPH_COLOR_COUNT];
      ctx.globalAlpha = 0.35 * opacity;
      ctx.fillStyle = surface;
      ctx.beginPath();
      ctx.roundRect(x, rowY, boxWidth, badgeHeight, 4);
      ctx.fill();
      ctx.globalAlpha = (theme === 'light' ? 0.06 : 0.08) * opacity;
      ctx.fillStyle = color;
      ctx.fill();
      ctx.globalAlpha = opacity;
      ctx.fillStyle = color;
      ctx.fillText(name, x + 6, rowY + (narrow ? 12 : 14));
      const hitTop = Math.max(rowY, view.top + padding - 20),
        hitBottom = Math.min(rowY + badgeHeight, view.top + view.height - 48),
        hitLeft = Math.max(x, left),
        hitRight = Math.min(x + boxWidth, labelRight);
      if (hitBottom > hitTop && hitRight > hitLeft)
        hits.push({
          x: hitLeft,
          y: hitTop,
          width: hitRight - hitLeft,
          height: hitBottom - hitTop,
          text: name,
          name: ref,
        });
    });
  }
  ctx.restore();
  return { badges: hits, messages: messageWidths, drawn, visible };
}
