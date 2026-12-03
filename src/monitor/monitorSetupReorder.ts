type RowLayout = { offsetTop: number; offsetHeight: number };

export function monitorSetupDropIndex(
  rows: readonly RowLayout[],
  listTop: number,
  draggedCenterY: number,
) {
  const center = draggedCenterY - listTop;
  let target: number | undefined;
  let distance = Infinity;
  // offsetTop is relative to the positioned list and ignores row transforms.
  rows.forEach(({ offsetTop, offsetHeight }, index) => {
    const next = Math.abs(center - (offsetTop + offsetHeight / 2));
    if (next < distance) {
      target = index;
      distance = next;
    }
  });
  return target;
}
