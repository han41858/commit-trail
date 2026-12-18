import type { Message } from '../../shared/i18n/messages';

type UpdateState = {
  visible: boolean;
  applying: boolean;
  error: Message | null;
};
type Worker = Pick<ServiceWorker, 'state'>;
type WorkerSnapshot = {
  active?: Worker | null;
  controller?: Worker | null;
};

const initial = (): UpdateState => ({
  visible: false,
  applying: false,
  error: null,
});

// App-version updates are independent of GitHub refreshes and never receive app data or tokens.
export class PwaUpdates {
  private state = initial();
  private listeners = new Set<() => void>();
  private worker: object | undefined;
  private dismissed = new WeakSet<object>();
  private reloading = false;
  private attempt:
    { worker: object; timer: ReturnType<typeof setTimeout> } | undefined;
  constructor(
    private readonly activate: () => Promise<void>,
    private readonly reload: () => void,
    private readonly readWorkers: () => WorkerSnapshot = () => ({}),
  ) {}
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  getSnapshot = () => this.state;
  private publish(patch: Partial<UpdateState>) {
    this.state = { ...this.state, ...patch };
    for (const listener of this.listeners) listener();
  }
  ready = (worker: object) => {
    const changed = this.worker !== worker;
    this.worker = worker;
    if (this.dismissed.has(worker) || this.state.applying) return;
    if (changed || !this.state.visible)
      this.publish({ visible: true, error: null });
  };
  dismiss = () => {
    if (this.state.applying) return;
    if (this.worker) this.dismissed.add(this.worker);
    this.publish({ visible: false, error: null });
  };
  controlled = (worker: object) => {
    if (this.reloading) return;
    if (!this.attempt) {
      this.ready(worker);
      return;
    }
    if (worker === this.attempt.worker) this.reloadOnce();
  };
  // The approved worker finished activating. Tabs without a controller get no control event.
  activated = (worker: object) => {
    if (worker === this.attempt?.worker) this.reloadOnce();
  };
  private reloadOnce() {
    if (this.reloading) return;
    this.reloading = true;
    clearTimeout(this.attempt?.timer);
    this.attempt = undefined;
    this.reload();
  }
  private reloadIfActivated(worker: object) {
    const { active, controller } = this.readWorkers();
    // An update can reuse the old worker's script URL; match the object.
    if (
      (active === worker && active.state === 'activated') ||
      (controller === worker && controller.state === 'activated')
    ) {
      this.reloadOnce();
      return true;
    }
    return false;
  }
  apply = async () => {
    const worker = this.worker;
    if (!worker || !this.state.visible || this.state.applying || this.reloading)
      return;
    const failed = () => {
      if (this.attempt !== attempt) return;
      this.attempt = undefined;
      clearTimeout(attempt.timer);
      this.publish({
        applying: false,
        error: { key: 'pwa.failed' },
      });
    };
    const attempt = {
      worker,
      timer: setTimeout(() => {
        if (this.attempt !== attempt) return;
        if (!this.reloadIfActivated(worker)) failed();
      }, 15000),
    };
    this.attempt = attempt;
    this.publish({ applying: true, error: null });
    try {
      if (!this.reloadIfActivated(worker)) await this.activate();
    } catch {
      failed();
    }
  };
}
