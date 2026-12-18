import { registerSW } from 'virtual:pwa-register';
import { PwaUpdates } from './PwaUpdates';

let registration: ServiceWorkerRegistration | undefined;
let started = false;
let activateWaiting: () => Promise<void> = async () => {};
export const pwaUpdates = new PwaUpdates(
  () => activateWaiting(),
  () => window.location.reload(),
  () => ({
    active: registration?.active,
    controller: navigator.serviceWorker.controller,
  }),
);

const watched = new WeakSet<ServiceWorker>();
function watch(worker: ServiceWorker) {
  if (watched.has(worker)) return;
  watched.add(worker);
  worker.addEventListener('statechange', () => {
    if (worker.state === 'activated') pwaUpdates.activated(worker);
  });
}
function offer(worker: ServiceWorker) {
  watch(worker);
  pwaUpdates.ready(worker);
}

export function registerPwa() {
  if (
    started ||
    !import.meta.env.PROD ||
    !window.isSecureContext ||
    !('serviceWorker' in navigator)
  )
    return;
  started = true;
  let previousController = navigator.serviceWorker.controller;
  const controllerChanged = () => {
    const controller = navigator.serviceWorker.controller;
    if (!controller || controller === previousController) return;
    const isUpdate = previousController !== null;
    previousController = controller;
    if (!isUpdate) return;
    watch(controller);
    pwaUpdates.controlled(controller);
  };
  navigator.serviceWorker.addEventListener(
    'controllerchange',
    controllerChanged,
  );
  activateWaiting = registerSW({
    onNeedRefresh: () => {
      const waiting = registration?.waiting;
      if (waiting) offer(waiting);
    },
    // Another tab's approval must not force this tab to reload while reading history.
    onNeedReload: controllerChanged,
    onRegisteredSW: (_url, value) => {
      registration = value;
      if (!value) return;
      if (value.waiting) offer(value.waiting);
      let lastCheck = Date.now();
      const check = () => {
        if (
          document.hidden ||
          !navigator.onLine ||
          value.installing ||
          Date.now() - lastCheck < 60000
        )
          return;
        lastCheck = Date.now();
        void value.update().catch(() => {
          /* Keep the installed shell on network/update failure. */
        });
      };
      setInterval(check, 60 * 60 * 1000);
      document.addEventListener('visibilitychange', check);
      window.addEventListener('online', check);
    },
    onRegisterError: () => {
      /* PWA support is optional; ordinary web/API behavior stays available. */
    },
  });
}
