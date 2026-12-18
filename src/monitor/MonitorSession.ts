import { formatMessage } from '../shared/i18n/messages';
import { History, type HistoryRefresh } from '../repository/history';
import { CommitInfoStore } from '../repository/CommitInfoStore';
import { measureRefresh } from '../shared/debug/measuredOperations';
import {
  RECHECK_DELAY,
  type RefreshResult,
} from '../shared/refresh/RefreshLoop';
import { normalizeMonitorRepositories } from './MonitorRepositories';
import type { BranchSelections } from '../repository/BranchSelections';

function combineRefreshResults(
  results: readonly RefreshResult[],
): RefreshResult {
  const failures = results.filter(
    ({ error, errorMessage }) => error || errorMessage,
  );
  // A translated cause follows the UI language; the joined text is English only.
  const message = failures.find(
    ({ errorMessage }) => errorMessage,
  )?.errorMessage;
  return {
    error:
      results
        .map(({ error }) => error)
        .filter(Boolean)
        .join(' · ') || undefined,
    ...(message ? { errorMessage: message } : {}),
    retryAt: Math.max(0, ...results.map(({ retryAt }) => retryAt || 0)),
  };
}

export type MonitorEntry = {
  repository: string;
  history: History;
  info: CommitInfoStore;
  primary: boolean;
  branch?: string;
};
type Snapshot = {
  active: boolean;
  settled: boolean;
  entries: readonly MonitorEntry[];
  running: ReadonlySet<MonitorEntry>;
  retryAt: number;
};
export class MonitorSession {
  private state: Snapshot = {
    active: false,
    settled: false,
    entries: [],
    running: new Set(),
    retryAt: 0,
  };
  private listeners = new Set<() => void>();
  private subscriptions = new Map<MonitorEntry, (() => void)[]>();
  private tasks = new Map<MonitorEntry, Promise<RefreshResult>>();
  private primaryPending: Promise<RefreshResult> | null = null;
  private authentication = 0;
  private token = '';
  private primaryRemoved = false;
  private primaryRevision = 0;
  // Histories whose head moved, with the time each may be read once more.
  private moved = new Map<History, number>();
  // Set by the owner of the refresh timer; returns that time.
  onHeadMoved: () => number = () => Date.now() + RECHECK_DELAY;
  constructor(
    private readonly history: History,
    private readonly info: CommitInfoStore,
    private readonly metadata: (
      repository: string,
      isPrivate: boolean,
      visit: boolean,
    ) => void,
    private readonly branchSelections?: BranchSelections,
  ) {}
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  getSnapshot = () => this.state;
  private isSettled(state: Snapshot) {
    return (
      state.active &&
      state.entries.length > 0 &&
      !state.running.size &&
      state.entries.every((entry) => {
        const history = entry.history.getSnapshot(),
          metadata = entry.info.getSnapshot();
        return (
          history.repo === entry.repository &&
          !history.busy &&
          !history.pendingSources.length &&
          (!history.meta ||
            (!metadata.busy &&
              (!entry.primary || metadata.repo === entry.repository)))
        );
      })
    );
  }
  private publish(patch: Partial<Snapshot> = {}) {
    const state = { ...this.state, ...patch };
    state.settled = this.isSettled(state);
    this.state = state;
    for (const listener of this.listeners) listener();
  }
  canRequest = () => this.state.retryAt <= Date.now();
  private rateLimited(): RefreshResult {
    return {
      errorMessage: { key: 'monitor.refreshRateLimited' },
      retryAt: this.state.retryAt,
      completion: null,
    };
  }
  authenticationChanged = (previous: string, next: string) => {
    if (previous !== next) {
      this.authentication++;
      this.stop();
      this.primaryPending = null;
      if (this.state.retryAt) this.publish({ retryAt: 0 });
    }
  };
  private observe = () => {
    const retryAt = Math.max(
      this.state.retryAt,
      ...this.state.entries.flatMap((entry) => [
        entry.history.getSnapshot().retryAt || 0,
        entry.info.getSnapshot().retryAt,
      ]),
    );
    if (
      retryAt > this.state.retryAt ||
      this.isSettled(this.state) !== this.state.settled
    )
      this.publish({ retryAt });
  };
  private currentWork(history: History) {
    const authentication = this.authentication,
      primaryRevision = this.primaryRevision,
      entry = this.state.entries.find((entry) => entry.history === history);
    return () =>
      authentication === this.authentication &&
      (history === this.history
        ? primaryRevision === this.primaryRevision
        : !!entry && this.state.active && this.state.entries.includes(entry));
  }
  // Anonymous automatic cycles read tags, releases and Actions only after the
  // repository reports a push. The policy is the same for single and split views.
  private metadataAfter(
    history: History,
    kind: 'manual' | 'auto',
    task: Promise<HistoryRefresh>,
    refresh: (idle: boolean) => Promise<RefreshResult>,
  ) {
    if (kind !== 'auto' || !history.anonymous) return refresh(false);
    const current = this.currentWork(history);
    // The two stores use separate readers. A limit reported by the repository
    // read must stop this follow-up before it sends anything.
    const follow = (idle: boolean, retryAt = 0): Promise<RefreshResult> => {
      if (!current()) return Promise.resolve({});
      const limit = Math.max(retryAt, this.state.retryAt);
      return limit > Date.now()
        ? Promise.resolve({ retryAt: limit })
        : refresh(idle);
    };
    return task.then(
      (result) => follow(result.repository !== 'changed', result.retryAt),
      () => follow(true),
    );
  }
  private entry(repository: string, branch?: string): MonitorEntry {
    const current = this.history.getSnapshot(),
      primary =
        !this.primaryRemoved &&
        current.repo === repository &&
        (!!current.meta || current.busy);
    return {
      repository,
      primary,
      branch,
      history: primary
        ? this.history
        : new History(this.metadata, this.branchSelections),
      info: primary ? this.info : new CommitInfoStore(),
    };
  }
  private attach(entry: MonitorEntry, restorePrimary = false) {
    this.subscriptions.set(entry, [
      entry.history.subscribe(this.observe),
      entry.info.subscribe(this.observe),
    ]);
    if (!entry.primary) this.run(entry, () => this.openEntry(entry));
    else if (restorePrimary) this.restore(entry, entry.branch);
    else if (this.primaryPending) {
      const pending = this.primaryPending;
      this.run(entry, () => pending);
    }
  }
  private restore(entry: MonitorEntry, branch?: string) {
    entry.branch = branch;
    const restore = () => {
      if (
        !this.state.active ||
        !this.state.entries.includes(entry) ||
        entry.branch !== branch
      )
        return;
      this.run(entry, async () => {
        await entry.history.restoreBase(branch);
        return this.combined(entry);
      });
    };
    const pending = this.tasks.get(entry);
    if (pending) void pending.then(restore);
    else restore();
  }
  private noteHeads = (history: History) => {
    const current = this.currentWork(history);
    return (result: HistoryRefresh) => {
      if (current() && result.headMoved)
        this.moved.set(history, this.onHeadMoved());
      return result;
    };
  };
  private rechecks: Promise<unknown> = Promise.resolve();
  // Settles when the rechecks started so far have finished.
  get rechecked() {
    return this.rechecks;
  }
  // Re-read the branches of the repositories whose heads moved and whose wait is
  // over, so a branch deleted right after its merge does not stay until the next
  // cycle. Each repository waits from its own change. The result never schedules
  // another recheck, and metadata is not read again. Returns the next due time.
  recheck = (discard = false, now = Date.now()): number | undefined => {
    if (discard || !this.canRequest()) {
      this.moved.clear();
      return undefined;
    }
    const ready: History[] = [];
    for (const [history, due] of this.moved) {
      const current = this.state.active
        ? this.state.entries.some((entry) => entry.history === history)
        : history === this.history;
      if (current && due > now) continue;
      this.moved.delete(history);
      const state = history.getSnapshot();
      if (current && state.meta && !state.error && !history.loadingBase)
        ready.push(history);
    }
    this.rechecks = Promise.allSettled([
      this.rechecks,
      ...ready.map((history) => {
        const current = this.currentWork(history);
        return history.refresh(undefined, 'recheck').then((result) => {
          if (current()) this.captureResult(result);
        });
      }),
    ]);
    return this.moved.size ? Math.min(...this.moved.values()) : undefined;
  };
  private combined(entry: MonitorEntry): RefreshResult {
    const state = entry.history.getSnapshot(),
      extras = entry.info.getSnapshot();
    return {
      error:
        state.error ||
        Object.values(extras.errors)
          .map((error) => formatMessage('en', error))
          .join(' · ') ||
        undefined,
      errorMessage:
        state.errorMessage ??
        (state.error ? undefined : Object.values(extras.errors)[0]),
      retryAt: Math.max(state.retryAt || 0, extras.retryAt),
    };
  }
  private captureResult = (result: RefreshResult) => {
    if (result.retryAt && result.retryAt > this.state.retryAt)
      this.publish({ retryAt: result.retryAt });
    return result;
  };
  private run(entry: MonitorEntry, work: () => Promise<RefreshResult>) {
    if (this.tasks.has(entry)) return;
    const task = Promise.resolve()
      .then<RefreshResult>(() =>
        this.state.active && this.state.entries.includes(entry) ? work() : {},
      )
      .catch((): RefreshResult => ({
        errorMessage: { key: 'monitor.updateFailed' },
      }))
      .then((result) => {
        if (
          this.tasks.get(entry) === task &&
          result.retryAt &&
          result.retryAt > this.state.retryAt
        )
          this.publish({ retryAt: result.retryAt });
        return result;
      })
      .finally(() => {
        if (this.tasks.get(entry) === task) {
          this.tasks.delete(entry);
          this.publish({ running: new Set(this.tasks.keys()) });
        }
      });
    this.tasks.set(entry, task);
    this.publish({ running: new Set(this.tasks.keys()) });
    return task;
  }
  private async settle(tasks: Promise<RefreshResult>[]) {
    const results = await Promise.allSettled(tasks);
    return results.map((result) => {
      if (result.status === 'rejected') throw result.reason;
      return result.value;
    });
  }
  private openEntry(entry: MonitorEntry) {
    return measureRefresh(
      'initial',
      entry.history,
      entry.info,
      async (cycle) => {
        let metadata: Promise<void> | undefined;
        // Match the single-repository flow: initialize metadata before commits arrive,
        // so opening its store cannot erase the renderer's first visible-SHA watch.
        const openMetadata = () => {
          if (
            metadata ||
            !entry.history.getSnapshot().meta ||
            !this.state.active ||
            !this.state.entries.includes(entry) ||
            !this.canRequest()
          )
            return;
          metadata = entry.info.open(entry.repository, this.token, cycle);
        };
        const unsubscribe = entry.history.subscribe(openMetadata);
        try {
          await entry.history.open(
            entry.repository,
            this.token,
            cycle,
            entry.branch,
          );
          if (!this.state.active || !this.state.entries.includes(entry)) {
            if (cycle) cycle.cancelled = true;
            return {};
          }
          await metadata;
          return this.combined(entry);
        } finally {
          unsubscribe();
        }
      },
    );
  }
  start = (
    repositories: readonly string[],
    token: string,
    branches: readonly (string | undefined)[] = [],
    restorePrimary = false,
  ) => {
    this.stop();
    this.token = token;
    const entries = normalizeMonitorRepositories(repositories).map(
      (repository) => {
        const index = repositories.findIndex(
          (value) => normalizeMonitorRepositories([value])[0] === repository,
        );
        return this.entry(repository, branches[index]);
      },
    );
    if (!entries.length) return;
    this.publish({ active: true, entries, running: new Set() });
    for (const entry of entries) {
      this.attach(entry, restorePrimary);
    }
    this.observe();
  };
  stop = () => {
    for (const subscriptions of this.subscriptions.values())
      for (const unsubscribe of subscriptions) unsubscribe();
    this.subscriptions.clear();
    for (const entry of this.state.entries)
      if (!entry.primary) {
        entry.history.cancel();
        entry.info.cancel();
      }
    this.tasks.clear();
    this.moved.clear();
    if (this.state.active)
      this.publish({ active: false, entries: [], running: new Set() });
  };
  // Reconcile active configuration by identity. Kept entries and their running
  // work remain untouched; only removed stores are cancelled and new ones open.
  reconcile = (
    repositories: readonly string[],
    branches: readonly (string | undefined)[] = [],
    restore: ReadonlySet<string> = new Set(),
  ) => {
    if (!this.state.active) return false;
    const names = normalizeMonitorRepositories(repositories);
    if (!names.length) return false;
    if (
      !restore.size &&
      names.length === this.state.entries.length &&
      names.every((name) =>
        this.state.entries.some((entry) => entry.repository === name),
      )
    )
      return this.reorder(names);
    const previous = this.state.entries,
      byRepository = new Map(
        previous.map((entry) => [entry.repository, entry]),
      ),
      entries = names.map(
        (name) =>
          byRepository.get(name) ??
          this.entry(
            name,
            branches[
              repositories.findIndex(
                (value) => normalizeMonitorRepositories([value])[0] === name,
              )
            ],
          ),
      );
    if (
      !restore.size &&
      entries.length === previous.length &&
      entries.every((entry, i) => entry === previous[i])
    )
      return true;
    for (const entry of previous) {
      if (entries.includes(entry)) continue;
      for (const unsubscribe of this.subscriptions.get(entry) || [])
        unsubscribe();
      this.subscriptions.delete(entry);
      this.tasks.delete(entry);
      this.moved.delete(entry.history);
      if (entry.primary) {
        this.primaryRemoved = true;
        this.primaryRevision++;
        this.primaryPending = null;
      }
      entry.history.cancel();
      entry.info.cancel();
    }
    this.publish({ entries, running: new Set(this.tasks.keys()) });
    for (const entry of entries) {
      if (!byRepository.has(entry.repository)) this.attach(entry);
      else if (restore.has(entry.repository))
        this.restore(
          entry,
          branches[
            repositories.findIndex(
              (name) =>
                normalizeMonitorRepositories([name])[0] === entry.repository,
            )
          ],
        );
    }
    this.observe();
    return true;
  };
  // The single-view stores outlive Split view, but a removed primary was
  // cancelled. Its normal open path must run when single view is restored.
  consumePrimaryRemoval = () => {
    const removed = this.primaryRemoved;
    this.primaryRemoved = false;
    return removed;
  };
  reorder = (repositories: readonly string[]) => {
    if (!this.state.active) return false;
    const names = normalizeMonitorRepositories(repositories);
    const byRepository = new Map(
      this.state.entries.map((entry) => [entry.repository, entry]),
    );
    if (
      names.length !== this.state.entries.length ||
      names.some((name) => !byRepository.has(name))
    )
      return false;
    const entries = names.map((name) => byRepository.get(name)!);
    if (entries.some((entry, index) => entry !== this.state.entries[index]))
      this.publish({ entries });
    return true;
  };
  refreshPrimary = (kind: 'manual' | 'auto'): Promise<RefreshResult> => {
    if (this.primaryPending) return this.primaryPending;
    if (!this.canRequest()) return Promise.resolve(this.rateLimited());
    // This refresh reads everything a pending recheck would have read.
    this.moved.delete(this.history);
    const authentication = this.authentication,
      primaryRevision = this.primaryRevision,
      observe = (result: RefreshResult) =>
        authentication === this.authentication &&
        primaryRevision === this.primaryRevision
          ? this.captureResult(result)
          : result;
    const task = measureRefresh(
      kind,
      this.history,
      this.info,
      async (cycle) => {
        const history: Promise<HistoryRefresh> = this.history.getSnapshot()
          .error
          ? this.history.retry().then(() => {
              const state = this.history.getSnapshot();
              return {
                error: state.error || undefined,
                ...(state.errorMessage
                  ? { errorMessage: state.errorMessage }
                  : {}),
                retryAt: state.retryAt || undefined,
              };
            })
          : this.history
              .refresh(cycle, kind)
              .then(this.noteHeads(this.history));
        const results = await this.settle([
          history.then(observe),
          this.metadataAfter(this.history, kind, history, (idle) =>
            this.info.refresh(false, undefined, cycle, idle),
          ).then(observe),
        ]);
        return combineRefreshResults(results);
      },
    ).finally(() => {
      if (this.primaryPending === task) this.primaryPending = null;
    });
    this.primaryPending = task;
    return task;
  };
  // The existing RefreshLoop owns the only deadline. Dispatch without awaiting the
  // slowest repository, so other columns can finish and refresh on the next tick.
  // Only this dispatch's newly started tasks determine its completion timestamp.
  refreshAll = (kind: 'manual' | 'auto'): Promise<RefreshResult> => {
    this.observe();
    if (!this.canRequest()) return Promise.resolve(this.rateLimited());
    if (this.state.retryAt) this.publish({ retryAt: 0 });
    const entries = this.state.entries,
      started: Promise<RefreshResult>[] = [],
      startedEntries: MonitorEntry[] = [];
    for (const entry of entries) {
      const state = entry.history.getSnapshot();
      // Boundary and metadata loads may stall; they do not hold back ref sync.
      // The stores share their own in-flight refreshes.
      if (this.tasks.has(entry) || entry.history.loadingBase) continue;
      this.moved.delete(entry.history);
      const task = this.run(entry, () =>
        !state.meta
          ? entry.primary
            ? entry.history.retry().then(() => this.combined(entry))
            : this.openEntry(entry)
          : entry.primary
            ? this.refreshPrimary(kind)
            : measureRefresh(kind, entry.history, entry.info, async (cycle) => {
                const history: Promise<HistoryRefresh> = state.error
                  ? entry.history.retry().then(() => this.combined(entry))
                  : entry.history
                      .refresh(cycle, kind)
                      .then(this.noteHeads(entry.history));
                const metadata =
                  entry.info.getSnapshot().repo === entry.repository
                    ? this.metadataAfter(entry.history, kind, history, (idle) =>
                        entry.info.refresh(false, undefined, cycle, idle),
                      )
                    : entry.info
                        .open(entry.repository, this.token, cycle)
                        .then(() => this.combined(entry));
                const observe = (result: RefreshResult) =>
                  this.state.active && this.state.entries.includes(entry)
                    ? this.captureResult(result)
                    : result;
                const results = await this.settle([
                  history.then(observe),
                  metadata.then(observe),
                ]);
                return combineRefreshResults(results);
              }),
      );
      if (task) {
        started.push(task);
        startedEntries.push(entry);
      }
    }
    return Promise.resolve({
      completion: started.length
        ? Promise.allSettled(started).then(
            () =>
              this.state.active &&
              startedEntries.some((entry) =>
                this.state.entries.includes(entry),
              ),
          )
        : null,
    });
  };
}
