import type { visibleGraphEdges } from './graphView';

type Edge = ReturnType<typeof visibleGraphEdges>[number];
type Range = {
  top: number;
  bottom: number;
  children?: readonly [Range, Range];
};

// Partition draw order, not the set of endpoints in view. Ancestor bounds
// allow whole offscreen ranges to be skipped without losing long merge edges.
export function graphEdgeWindow(edges: readonly Edge[]) {
  const build = (first: number, end: number): Range => {
    if (end - first <= 16) {
      let top = Infinity,
        bottom = -Infinity;
      for (let i = first; i < end; i++) {
        const { from, to } = edges[i];
        top = Math.min(top, from.y, to.y);
        bottom = Math.max(bottom, from.y, to.y);
      }
      return { top, bottom };
    }
    const middle = first + Math.floor((end - first) / 2),
      a = build(first, middle),
      b = build(middle, end);
    return {
      top: Math.min(a.top, b.top),
      bottom: Math.max(a.bottom, b.bottom),
      children: [a, b],
    };
  };
  const root = build(0, edges.length);
  return (top: number, bottom: number) => {
    const result: Edge[] = [];
    const visit = (range: Range, first: number, end: number) => {
      if (range.bottom < top || range.top > bottom) return;
      if (range.children) {
        const middle = first + Math.floor((end - first) / 2);
        visit(range.children[0], first, middle);
        visit(range.children[1], middle, end);
        return;
      }
      for (let i = first; i < end; i++) {
        const edge = edges[i];
        if (
          Math.max(edge.from.y, edge.to.y) >= top &&
          Math.min(edge.from.y, edge.to.y) <= bottom
        )
          result.push(edge);
      }
    };
    visit(root, 0, edges.length);
    return result;
  };
}

// The cubic's controls are (from.x, midY) and (to.x, midY), so both
// coordinates are monotone. For corner overlaps, bound X over only the part
// of the curve that is inside the padded vertical drawing interval.
export function edgeCrossesWindow(
  { from, to }: Pick<Edge, 'from' | 'to'>,
  left: number,
  top: number,
  right: number,
  bottom: number,
) {
  const [start, end] = from.y <= to.y ? [from, to] : [to, from],
    minX = Math.min(from.x, to.x),
    maxX = Math.max(from.x, to.x);
  if (end.y < top || start.y > bottom || maxX < left || minX > right)
    return false;
  if ((minX >= left && maxX <= right) || (start.y >= top && end.y <= bottom))
    return true;

  const xAtY = (y: number, upper: boolean) => {
    if (y <= start.y) return start.x;
    if (y >= end.y) return end.x;
    const fraction = (y - start.y) / (end.y - start.y);
    let lo = 0,
      hi = 1;
    for (let i = 0; i < 22; i++) {
      const t = (lo + hi) / 2;
      if (t * (1.5 + t * (t - 1.5)) < fraction) lo = t;
      else hi = t;
    }
    // Round outward in parameter space so a near-boundary curve is retained.
    const t = upper ? hi : lo;
    return start.x + (end.x - start.x) * t * t * (3 - 2 * t);
  };
  const a = xAtY(top, false),
    b = xAtY(bottom, true);
  return Math.max(a, b) >= left && Math.min(a, b) <= right;
}
