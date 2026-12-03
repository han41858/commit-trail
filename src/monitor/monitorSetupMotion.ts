export function monitorSetupDropIndex(list: HTMLOListElement, clientY: number) {
  const y = clientY - list.getBoundingClientRect().top - list.clientTop;
  let target: number | undefined,
    distance = Infinity;
  // The positioned list is the rows' offset parent. Offsets ignore transforms.
  for (let index = 0; index < list.children.length; index++) {
    const row = list.children[index] as HTMLElement;
    const next = Math.abs(y - (row.offsetTop + row.offsetHeight / 2));
    if (next < distance) {
      target = index;
      distance = next;
    }
  }
  return target;
}

export class MonitorSetupMotion {
  private readonly animations = new Map<Element, Animation>();

  cancel(row?: Element) {
    if (row) {
      this.animations.get(row)?.cancel();
      this.animations.delete(row);
    } else {
      for (const animation of this.animations.values()) animation.cancel();
      this.animations.clear();
    }
  }

  capture(list: HTMLOListElement, from: number, to: number, reduced: boolean) {
    if (reduced) {
      this.cancel();
      return;
    }
    if (from === to) return;
    // List-relative positions keep scrolling out of the animation delta. Read
    // the current visual position so reversing a move doesn't snap the row.
    const top = list.getBoundingClientRect().top;
    const before = [...list.children]
      .slice(Math.min(from, to), Math.max(from, to) + 1)
      .filter((row) => row !== list.children[from])
      .map((row) => ({ row, top: row.getBoundingClientRect().top - top }));

    return () => {
      for (const { row } of before) this.cancel(row);
      const top = list.getBoundingClientRect().top;
      const moves = before.map(({ row, top: start }) => ({
        row,
        delta: start - (row.getBoundingClientRect().top - top),
      }));
      for (const { row, delta } of moves) {
        if (!delta) continue;
        const animation = row.animate(
          [{ transform: `translateY(${delta}px)` }, { transform: 'none' }],
          { duration: 140, easing: 'ease-out', fill: 'backwards' },
        );
        this.animations.set(row, animation);
        animation.onfinish = () => {
          if (this.animations.get(row) === animation)
            this.animations.delete(row);
        };
      }
    };
  }
}
