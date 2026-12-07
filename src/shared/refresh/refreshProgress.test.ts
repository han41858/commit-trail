import { test } from 'node:test';
import assert from 'node:assert/strict';
import { watchRefreshProgress } from './refreshProgress';
import { RefreshLoop, type RefreshClock } from './RefreshLoop';

function fixture() {
  let now = 1000;
  let id = 0;
  const timers = new Map<number, { due: number; run: () => void }>();
  const clock: RefreshClock = {
    now: () => now,
    set: (run, ms) => {
      timers.set(++id, { due: now + ms, run });
      return id;
    },
    clear: (key) => timers.delete(key as number),
  };
  const page = Object.assign(new EventTarget(), { hidden: false });
  const network = new EventTarget();
  const motion = Object.assign(new EventTarget(), { matches: false });
  const samples: number[] = [];
  return {
    clock,
    timers,
    samples,
    network,
    watch: (nextAt: number, interval: number, output = samples) =>
      watchRefreshProgress(nextAt, interval, (value) => output.push(value), {
        clock,
        page,
        network,
        motion,
      }),
    advance(ms: number) {
      // Callbacks run at the advanced time, even if their deadline was earlier.
      now += ms;
      for (const [key, { due, run }] of [...timers]) {
        if (due <= now && timers.delete(key)) run();
      }
    },
    setHidden(hidden: boolean) {
      page.hidden = hidden;
      page.dispatchEvent(new Event('visibilitychange'));
    },
    setReducedMotion(matches: boolean) {
      motion.matches = matches;
      motion.dispatchEvent(new Event('change'));
    },
  };
}

test('all supported intervals update in steps and late ticks use the actual deadline', () => {
  for (const interval of [30000, 60000, 300000]) {
    const time = fixture();
    const stop = time.watch(1000 + interval, interval);
    assert.equal(time.timers.size, 1);
    time.advance(2999);
    assert.deepEqual(time.samples, [0]);
    time.advance(1);
    time.advance(9000);
    assert.deepEqual(time.samples, [0, 300000 / interval, 1200000 / interval]);
    assert.equal(time.timers.size, 1);
    time.advance(interval - 12000);
    assert.equal(time.samples.at(-1), 100);
    assert.equal(time.timers.size, 0);
    stop?.();
  }
});

test('hidden pages do not tick and resume immediately, including past the deadline', () => {
  const time = fixture();
  time.setHidden(true);
  const stop = time.watch(61000, 60000);
  time.advance(12000);
  assert.equal(time.timers.size, 0);
  assert.deepEqual(time.samples, []);

  time.setHidden(false);
  assert.deepEqual(time.samples, [20]);
  assert.equal(time.timers.size, 1);
  time.setHidden(true);
  assert.equal(time.timers.size, 0);
  time.advance(15000);
  time.network.dispatchEvent(new Event('online'));
  assert.deepEqual(time.samples, [20]);
  assert.equal(time.timers.size, 0);
  time.setHidden(false);
  assert.deepEqual(time.samples, [20, 45]);

  time.setHidden(true);
  time.advance(60000);
  time.setHidden(false);
  assert.deepEqual(time.samples, [20, 45, 100]);
  assert.equal(time.timers.size, 0);
  stop?.();
});

test('handing off the indicator keeps the deadline and removes the old timer and listeners', () => {
  const time = fixture();
  const collapsed: number[] = [];
  const expanded: number[] = [];
  const stopCollapsed = time.watch(31000, 30000, collapsed);
  time.advance(4500);
  stopCollapsed?.();
  assert.equal(time.timers.size, 0);

  const stopExpanded = time.watch(31000, 30000, expanded);
  assert.deepEqual(expanded, [15]);
  assert.equal(time.timers.size, 1);
  time.advance(1500);
  time.network.dispatchEvent(new Event('online'));
  assert.deepEqual(expanded, [15, 20]);
  assert.equal(time.timers.size, 1);
  time.advance(3000);
  assert.deepEqual(expanded, [15, 20, 30]);
  assert.deepEqual(collapsed, [0, 15]);
  stopExpanded?.();
  time.setHidden(true);
  time.setHidden(false);
  time.network.dispatchEvent(new Event('online'));
  assert.equal(time.timers.size, 0);
  assert.deepEqual(expanded, [15, 20, 30]);
});

test('reduced motion cancels or prevents ticks and disabling it resyncs with the deadline', () => {
  const time = fixture();
  time.setReducedMotion(true);
  const stop = time.watch(31000, 30000);
  assert.equal(time.timers.size, 0);
  time.advance(6000);
  assert.deepEqual(time.samples, []);
  time.setReducedMotion(false);
  assert.deepEqual(time.samples, [20]);
  assert.equal(time.timers.size, 1);
  time.setReducedMotion(true);
  assert.equal(time.timers.size, 0);
  time.advance(3000);
  assert.deepEqual(time.samples, [20]);
  stop?.();
});

test('a future retry window holds the fill empty and invalid deadlines do not start timers', () => {
  const time = fixture();
  for (const invalid of [0, -1, NaN, Infinity]) {
    assert.equal(time.watch(invalid, 30000), undefined);
    assert.equal(time.watch(31000, invalid), undefined);
  }
  assert.equal(time.timers.size, 0);
  assert.ok(time.samples.every((value) => value === 0));

  const retry: number[] = [];
  const stop = time.watch(91000, 30000, retry);
  time.advance(62999);
  assert.deepEqual(retry, [0]);
  time.advance(1);
  assert.deepEqual(retry, [0, 10]);
  stop?.();
});

test('manual and automatic completion provide new deadlines without the fill triggering refresh', async () => {
  const time = fixture();
  const kinds: string[] = [];
  const loop = new RefreshLoop(
    async (kind) => {
      kinds.push(kind);
      return {};
    },
    () => true,
    time.clock,
  );
  let interval = 60000;
  loop.configure('repo', true, interval);
  loop.loaded();
  let stop = time.watch(loop.getSnapshot().nextAt, interval);
  time.advance(15000);
  assert.equal(time.samples.at(-1), 25);
  assert.deepEqual(kinds, []);

  stop?.();
  await loop.refresh();
  stop = time.watch(loop.getSnapshot().nextAt, interval);
  assert.equal(time.samples.at(-1), 0);
  time.advance(59999);
  assert.deepEqual(kinds, ['manual']);
  time.advance(1);
  await new Promise<void>((resolve) => setImmediate(resolve));
  assert.deepEqual(kinds, ['manual', 'auto']);
  stop?.();
  stop = time.watch(loop.getSnapshot().nextAt, interval);
  assert.equal(time.samples.at(-1), 0);

  stop?.();
  interval = 300000;
  loop.configure('repo', true, interval);
  stop = time.watch(loop.getSnapshot().nextAt, interval);
  time.advance(30000);
  assert.equal(time.samples.at(-1), 10);
  stop?.();
  loop.stop();
  assert.equal(time.timers.size, 0);
});
