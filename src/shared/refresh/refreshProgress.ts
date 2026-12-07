import type { RefreshClock } from './RefreshLoop';

type ProgressEnvironment = {
  clock: RefreshClock;
  page: EventTarget & { readonly hidden: boolean };
  network: EventTarget;
  motion: EventTarget & { readonly matches: boolean };
};

const PROGRESS_STEP = 3000;
const MAX_TIMEOUT = 2_147_483_647;

function browserEnvironment(): ProgressEnvironment {
  return {
    clock: {
      now: () => Date.now(),
      set: (fn, ms) => window.setTimeout(fn, ms),
      clear: (id) => window.clearTimeout(id as number),
    },
    page: document,
    network: window,
    motion: window.matchMedia('(prefers-reduced-motion: reduce)'),
  };
}

// Only sample the existing deadline; RefreshLoop owns all refresh scheduling.
export function watchRefreshProgress(
  nextAt: number,
  interval: number,
  publish: (percent: number) => void,
  environment?: ProgressEnvironment,
) {
  if (
    !Number.isFinite(nextAt) ||
    nextAt <= 0 ||
    !Number.isFinite(interval) ||
    interval <= 0
  ) {
    publish(0);
    return;
  }

  const { clock, page, network, motion } = environment ?? browserEnvironment();
  const startAt = nextAt - interval;
  let timer: unknown;
  const cancelTick = () => {
    if (timer === undefined) return;
    clock.clear(timer);
    timer = undefined;
  };
  const sync = () => {
    cancelTick();
    if (page.hidden || motion.matches) return;

    const now = clock.now();
    const elapsed = Math.min(interval, Math.max(0, now - startAt));
    publish((100 * elapsed) / interval);
    if (now >= nextAt) return;

    // A retry deadline can put the start in the future. Wait for the first
    // meaningful step instead of sampling an empty fill repeatedly.
    const stepIn = Math.max(0, startAt - now) + PROGRESS_STEP;
    timer = clock.set(
      () => {
        timer = undefined;
        sync();
      },
      Math.min(stepIn, nextAt - now, MAX_TIMEOUT),
    );
  };

  page.addEventListener('visibilitychange', sync);
  network.addEventListener('online', sync);
  motion.addEventListener('change', sync);
  sync();
  return () => {
    cancelTick();
    page.removeEventListener('visibilitychange', sync);
    network.removeEventListener('online', sync);
    motion.removeEventListener('change', sync);
  };
}
