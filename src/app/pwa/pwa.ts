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

export function registerPwa() {
  if (
    started ||
    !import.meta.env.PROD ||
    !window.isSecureContext ||
    !('serviceWorker' in navigator)
  )
    return;
  started = true;
  activateWaiting = registerSW({
    onNeedRefresh: () => {
      const waiting = registration?.waiting;
      if (waiting) pwaUpdates.ready(waiting);
    },
    // Another tab's approval must not force this tab to reload while reading history.
    onNeedReload: () => {
      const controller = navigator.serviceWorker.controller;
      if (controller) pwaUpdates.controlled(controller);
    },
    onRegisteredSW: (_url, value) => {
      registration = value;
      if (!value) return;
      if (value.waiting) pwaUpdates.ready(value.waiting);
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
