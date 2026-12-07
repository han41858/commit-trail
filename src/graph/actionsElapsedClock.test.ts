import { test } from 'node:test';
import assert from 'node:assert/strict';
import { watchActionsElapsed } from './actionsElapsedClock';

function fixture(hidden = false) {
  const page = Object.assign(new EventTarget(), { hidden });
  const timers = new Map<number, () => void>();
  const samples: number[] = [];
  let now = 1000,
    nextId = 0;
  return {
    timers,
    samples,
    watch: () =>
      watchActionsElapsed((value) => samples.push(value), {
        page,
        now: () => now,
        setInterval: (tick, ms) => {
          assert.equal(ms, 1000);
          timers.set(++nextId, tick);
          return nextId;
        },
        clearInterval: (id) => timers.delete(id),
      }),
    advance(ms: number) {
      now += ms;
      for (const tick of timers.values()) tick();
    },
    setHidden(hidden: boolean) {
      page.hidden = hidden;
      page.dispatchEvent(new Event('visibilitychange'));
    },
  };
}

test('elapsed clock starts only when visible and resumes at the current time', () => {
  const time = fixture(true);
  const stop = time.watch();
  assert.equal(time.timers.size, 0);
  assert.deepEqual(time.samples, []);
  time.advance(5000);
  time.setHidden(false);
  assert.deepEqual(time.samples, [6000]);
  assert.equal(time.timers.size, 1);
  time.advance(1000);
  assert.deepEqual(time.samples, [6000, 7000]);

  time.setHidden(true);
  assert.equal(time.timers.size, 0);
  time.advance(30000);
  assert.deepEqual(time.samples, [6000, 7000]);
  time.setHidden(false);
  assert.deepEqual(time.samples, [6000, 7000, 37000]);
  time.setHidden(false);
  assert.equal(time.timers.size, 1);
  const beforeTick = time.samples.length;
  time.advance(1000);
  assert.deepEqual(time.samples.slice(beforeTick), [38000]);
  stop();
});

test('elapsed clock cleanup prevents ticks and restarts after completion or dismissal', () => {
  for (const hidden of [false, true]) {
    const time = fixture();
    const stop = time.watch();
    assert.equal(time.timers.size, 1);
    time.setHidden(hidden);
    const beforeCleanup = time.samples.slice();
    stop();
    assert.equal(time.timers.size, 0);
    time.setHidden(true);
    time.setHidden(false);
    time.advance(1000);
    assert.deepEqual(time.samples, beforeCleanup);
    assert.equal(time.timers.size, 0);

    const stopReopened = time.watch();
    assert.deepEqual(time.samples.slice(beforeCleanup.length), [2000]);
    assert.equal(time.timers.size, 1);
    stopReopened();
  }
});
