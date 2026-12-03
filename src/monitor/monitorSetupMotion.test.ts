import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MonitorSetupMotion,
  monitorSetupDropIndex,
} from './monitorSetupMotion';

function setup() {
  let top = 100;
  const starts: { index: number; delta: number; duration: unknown }[] = [];
  const rows = Array.from({ length: 4 }, (_, index) => ({
    translation: 0,
    offsetHeight: 45,
    get offsetTop(): number {
      return children.indexOf(this) * this.offsetHeight;
    },
    getBoundingClientRect() {
      return { top: top + this.offsetTop + this.translation };
    },
    animate(frames: Keyframe[], options: KeyframeAnimationOptions) {
      const delta = Number.parseFloat(String(frames[0].transform).slice(11));
      this.translation = delta;
      starts.push({ index, delta, duration: options.duration });
      return {
        cancel: () => {
          this.translation = 0;
        },
      };
    },
  }));
  const children = [...rows];
  const list = {
    children,
    clientTop: 0,
    getBoundingClientRect: () => ({ top }),
  } as unknown as HTMLOListElement;
  return {
    list,
    rows,
    starts,
    move(from: number, to: number) {
      const [row] = children.splice(from, 1);
      children.splice(to, 0, row);
    },
    scrollBy(pixels: number) {
      top -= pixels;
    },
  };
}

test('only displaced neighbors animate, continuing from their visual positions on reversal', () => {
  const { list, rows, move, starts } = setup();
  const motion = new MonitorSetupMotion();
  assert.equal(motion.capture(list, 0, 0, false), undefined);

  const down = motion.capture(list, 0, 2, false);
  move(0, 2);
  down!();
  assert.deepEqual(starts, [
    { index: 1, delta: 45, duration: 140 },
    { index: 2, delta: 45, duration: 140 },
  ]);

  rows[1].translation = rows[2].translation = 22.5;
  const up = motion.capture(list, 2, 0, false);
  move(2, 0);
  up!();
  assert.deepEqual(starts.slice(2), [
    { index: 1, delta: -22.5, duration: 140 },
    { index: 2, delta: -22.5, duration: 140 },
  ]);
});

test('scrolling changes the drop position without feeding animation coordinates back into hit testing', () => {
  const { list, move, starts, scrollBy } = setup();
  const motion = new MonitorSetupMotion();
  const play = motion.capture(list, 0, 2, false);
  move(0, 2);

  assert.equal(monitorSetupDropIndex(list, 140), 0);
  scrollBy(12);
  assert.equal(monitorSetupDropIndex(list, 140), 1);
  play!();
  assert.equal(starts[0].delta, 45);
  assert.equal(monitorSetupDropIndex(list, 140), 1);
  motion.cancel();
  assert.equal(monitorSetupDropIndex(list, 140), 1);
});

test('reduced motion settles an active animation and skips further motion', () => {
  const { list, rows, move, starts } = setup();
  const motion = new MonitorSetupMotion();
  const play = motion.capture(list, 0, 1, false);
  move(0, 1);
  play!();
  assert.equal(rows[1].translation, 45);

  assert.equal(motion.capture(list, 1, 0, true), undefined);
  move(1, 0);
  assert.equal(rows[1].translation, 0);
  assert.equal(starts.length, 1);
});
