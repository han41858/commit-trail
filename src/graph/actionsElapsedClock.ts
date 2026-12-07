type ElapsedEnvironment = {
  page: EventTarget & { readonly hidden: boolean };
  now: () => number;
  setInterval: (tick: () => void, ms: number) => number;
  clearInterval: (id: number) => void;
};

export function watchActionsElapsed(
  publish: (now: number) => void,
  environment: ElapsedEnvironment = {
    page: document,
    now: () => Date.now(),
    setInterval: (tick, ms) => window.setInterval(tick, ms),
    clearInterval: (id) => window.clearInterval(id),
  },
) {
  const { page, now } = environment;
  let timer: number | undefined;
  const stopTicking = () => {
    if (timer === undefined) return;
    environment.clearInterval(timer);
    timer = undefined;
  };
  const sync = () => {
    if (page.hidden) {
      stopTicking();
      return;
    }
    if (timer === undefined) timer = environment.setInterval(sync, 1000);
    publish(now());
  };

  page.addEventListener('visibilitychange', sync);
  sync();
  return () => {
    page.removeEventListener('visibilitychange', sync);
    stopTicking();
  };
}
