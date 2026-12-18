import { debug, type DebugCycle } from '../shared/debug/debug';
import {
  GitHubError,
  githubErrorDetail,
  branchByName,
  branchesPage,
  closedPullsPage,
  github,
  branchActivityPage,
} from '../shared/github/api';
import {
  preferredBranch,
  PullCounts,
  RECOMMENDATION_LIMIT,
} from './recommendations';
import { HistoryCommitPages } from './HistoryCommitPages';
import { GitHubReader } from '../shared/github/GitHubReader';
import {
  commitAncestry,
  historyFrontiers,
  historyRange,
} from './historyTraversal';
import {
  parseRepo,
  commitTime,
  type Branch,
  type Commit,
  type HistoryFrontier,
} from '../shared/model';
import type { BranchSelections } from './BranchSelections';
import { formatMessage, type Message } from '../shared/i18n/messages';
import { branchName } from './branchName';

class HistoryError extends Error {
  constructor(readonly detail: Message) {
    super(formatMessage('en', detail));
  }
}

const historyErrorDetail = (error: unknown) =>
  error instanceof HistoryError ? error.detail : githubErrorDetail(error);

type Meta = {
  default_branch: string;
  description: string | null;
  stargazers_count: number;
  private?: boolean;
  pushed_at?: string | null;
};
export type HistoryRefresh = {
  error?: string;
  errorMessage?: Message;
  retryAt?: number;
  // Set only when this refresh compared the repository with GitHub.
  repository?: 'changed' | 'unchanged';
  // A known branch points at another commit. A merge of any kind looks like this,
  // and GitHub removes the merged branch a few seconds afterwards.
  headMoved?: true;
};
export type HistorySnapshot = {
  repo: string;
  refreshVersion: number;
  baseHead: string;
  refreshError: string;
  refreshErrorMessage?: Message;
  refreshNotice: Message | null;
  meta: Meta | null;
  base: string;
  reverse: boolean;
  discoveryError: string;
  discoveryErrorMessage?: Message;
  discoveryRetryAt: number | null;
  commits: Commit[];
  branches: Branch[];
  busy: boolean;
  error: string;
  errorMessage?: Message;
  retryAt: number | null;
  more: boolean;
  moreBranches: boolean;
  frontiers: HistoryFrontier[];
  pendingSources: string[];
  ranking: {
    counts: Record<string, number>;
    scanned: number;
    busy: boolean;
    complete: boolean;
    error: Message | null;
    retryAt: number | null;
  };
  branchSearch: { busy: boolean; error: Message | null };
};
const empty = (): HistorySnapshot => ({
  repo: '',
  refreshVersion: 0,
  baseHead: '',
  refreshError: '',
  refreshNotice: null,
  meta: null,
  base: '',
  reverse: false,
  discoveryError: '',
  discoveryRetryAt: null,
  commits: [],
  branches: [],
  busy: false,
  error: '',
  retryAt: null,
  more: false,
  moreBranches: false,
  frontiers: [],
  pendingSources: [],
  ranking: {
    counts: {},
    scanned: 0,
    busy: false,
    complete: false,
    error: null,
    retryAt: null,
  },
  branchSearch: { busy: false, error: null },
});
const accessFailure = (error: unknown) =>
  error instanceof GitHubError &&
  (!!error.retryAt || [401, 403, 429].includes(error.status));

// Ref names never drive history loading. Repository activity supplies independent
// live heads that cannot be discovered by following the selected head's parents.
export class History {
  constructor(
    private readonly onRepositoryMetadata?: (
      repository: string,
      isPrivate: boolean,
      visit: boolean,
    ) => void,
    private readonly branchSelections?: BranchSelections,
  ) {}
  private requestedBranch?: string;
  private initialResolved = false;
  private restoreController: AbortController | null = null;
  private pendingRestore: { branch?: string } | null = null;
  private snapshot = empty();
  private debugInitial?: DebugCycle;
  private refreshReader: GitHubReader | null = null;
  private branchScan: { page: number; refs: Map<string, Branch> } | null = null;
  private catalogComplete = false;
  private deletedRefs = new Set<string>();
  private refreshing: Promise<HistoryRefresh> | null = null;
  private seenPush: string | undefined;
  private syncedPush: string | undefined;
  private listeners = new Set<() => void>();
  private controllers = new Set<AbortController>();
  private generation = 0;
  private commitPages = new HistoryCommitPages();
  private sourceTasks = new Map<string, Promise<void>>();
  private failedSources = new Set<string>();
  private discoveryTask: {
    signal: AbortSignal;
    promise: Promise<void>;
  } | null = null;
  private commits = new Map<string, Commit>();
  private started = false;
  private historyHead = '';
  private nextPage = 0;
  private forwardWindow: Commit[] = [];
  private activity = new Map<string, number>();
  private latestActivity = new Map<
    string,
    { time: number; deleted: boolean }
  >();
  private activityCursor: string | undefined;
  private activityRequested = new Set<string>();
  private activityNext = true;
  private oldestActivity = Infinity;
  private admitted = new Map<string, number>();
  private sideCommits = new Set<string>();
  private refsPage = 0;
  private refsNext = true;
  private token = '';
  private retryRefs = false;
  private rankingController: AbortController | null = null;
  private searchController: AbortController | null = null;
  private pulls = new PullCounts();
  private pullPage = 0;
  private pullsNext = true;
  private checkedRefs = new Map<string, Branch | null>();
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  getSnapshot = () => this.snapshot;
  setToken = (token: string) => {
    this.token = token;
  };
  get anonymous() {
    return !this.token;
  }
  // Opening, base selection and direction changes rebuild the traversal.
  get loadingBase() {
    return this.snapshot.busy && !this.started;
  }
  private publish(patch: Partial<HistorySnapshot> = {}) {
    this.snapshot = {
      ...this.snapshot,
      ...('error' in patch ? { errorMessage: undefined } : {}),
      ...('refreshError' in patch ? { refreshErrorMessage: undefined } : {}),
      ...('discoveryError' in patch
        ? { discoveryErrorMessage: undefined }
        : {}),
      ...patch,
    };
    this.snapshot.more = this.snapshot.frontiers.length > 0;
    this.snapshot.moreBranches = this.refsNext;
    for (const listener of this.listeners) listener();
  }
  private current(signal: AbortSignal) {
    signal.throwIfAborted();
  }
  private async run(
    task: (signal: AbortSignal) => Promise<void>,
    clearError = true,
  ) {
    const controller = new AbortController();
    this.controllers.add(controller);
    debug.bind(controller.signal, this.debugInitial);
    this.publish({
      busy: true,
      ...(clearError ? { error: '', retryAt: null } : {}),
    });
    try {
      await task(controller.signal);
    } catch (error) {
      if (!controller.signal.aborted) {
        const retryAt =
          error instanceof GitHubError ? error.retryAt || null : null;
        if (
          !this.snapshot.error ||
          (retryAt || 0) > (this.snapshot.retryAt || 0)
        )
          this.publish({
            error: (error as Error).message,
            errorMessage: historyErrorDetail(error),
            retryAt,
          });
      }
    } finally {
      if (this.controllers.delete(controller) && !controller.signal.aborted)
        this.publish({ busy: this.controllers.size > 0 });
    }
  }
  cancel = () => {
    this.restoreController?.abort();
    this.refreshReader?.cancel();
    this.generation++;
    for (const controller of this.controllers) {
      debug.cancelSignal(controller.signal);
      controller.abort();
    }
    this.rankingController?.abort();
    this.searchController?.abort();
  };
  private resetTraversal() {
    for (const controller of this.controllers) {
      debug.cancelSignal(controller.signal);
      controller.abort();
    }
    this.controllers.clear();
    this.generation++;
    this.refreshReader?.cancel();
    this.refreshReader = null;
    this.branchScan = null;
    this.catalogComplete = !this.refsNext;
    this.refreshing = null;
    this.commitPages.reset();
    this.sourceTasks.clear();
    this.failedSources.clear();
    this.discoveryTask = null;
    this.commits.clear();
    this.admitted.clear();
    this.sideCommits.clear();
    this.retryRefs = false;
    this.started = false;
    this.historyHead = '';
    this.nextPage = 0;
    this.forwardWindow = [];
  }
  private fetchCommits(
    ref: string,
    page: number,
    signal: AbortSignal,
    since?: number,
  ) {
    return this.commitPages.get(
      this.snapshot.repo,
      ref,
      page,
      this.token,
      signal,
      since,
    );
  }
  clear = () => {
    this.requestedBranch = undefined;
    this.initialResolved = false;
    this.pendingRestore = null;
    this.cancel();
    this.resetTraversal();
    this.rankingController = null;
    this.searchController = null;
    this.token = '';
    this.pulls = new PullCounts();
    this.pullPage = 0;
    this.pullsNext = true;
    this.checkedRefs.clear();
    this.deletedRefs.clear();
    this.seenPush = undefined;
    this.syncedPush = undefined;
    this.activity.clear();
    this.latestActivity.clear();
    this.activityCursor = undefined;
    this.activityRequested.clear();
    this.activityNext = true;
    this.oldestActivity = Infinity;
    this.refsPage = 0;
    this.refsNext = false;
    this.snapshot = empty();
    this.publish();
  };
  private integrate(
    data: Commit[],
    patch: Partial<HistorySnapshot> = {},
    cycle = this.debugInitial,
  ) {
    let changed =
      this.snapshot.commits.length !== this.commits.size ||
      this.snapshot.commits.some((commit) => !this.commits.has(commit.sha));
    for (const commit of data)
      if (!this.commits.has(commit.sha)) {
        this.commits.set(commit.sha, commit);
        changed = true;
      }
    const frontiers = historyFrontiers(this.commits, {
      reverse: this.snapshot.reverse,
      nextPage: this.nextPage,
      forwardWindow: this.forwardWindow,
      sideCommits: this.sideCommits,
    });
    const range = this.historyRange();
    if (range && this.activityNeeded(range, patch.branches))
      frontiers.push({ sha: range.anchor, sources: ['activity'] });
    const commits = changed
      ? [...this.commits.values()]
      : this.snapshot.commits;
    debug.bindGraph(commits, cycle);
    this.publish({ ...patch, ...(changed ? { commits } : {}), frontiers });
  }
  private async start(signal: AbortSignal) {
    const first = await this.fetchCommits(this.snapshot.base, 1, signal);
    this.current(signal);
    this.historyHead = first.data[0]?.sha || '';
    let result = first;
    if (this.snapshot.reverse) {
      if (first.next && !first.lastPage)
        throw new HistoryError({ key: 'branch.oldestPageUnavailable' });
      const last = first.lastPage || 1;
      if (last > 1) {
        result = await this.fetchCommits(this.historyHead, last, signal);
        this.current(signal);
      }
      this.nextPage = last - 1;
      this.forwardWindow = result.data;
    }
    this.publish({ baseHead: this.historyHead });
    if (this.historyHead)
      this.addRefs([
        { name: this.snapshot.base, commit: { sha: this.historyHead } },
      ]);
    this.started = true;
    this.integrate(result.data);
    await this.discoverActive(signal);
  }
  private historyRange() {
    return historyRange(this.commits, this.historyHead, this.forwardWindow);
  }
  private activityCandidates(
    range: { min: number; max: number },
    branches = this.snapshot.branches,
  ) {
    const listed =
      !this.refsNext && !this.branchScan
        ? new Set(branches.map(({ name }) => name))
        : undefined;
    const candidates: [string, number][] = [];
    for (const [name, latest] of this.latestActivity) {
      if (name === this.snapshot.base || this.deletedRefs.has(name)) continue;
      const admitted = this.admitted.get(name);
      if (admitted !== undefined && range.min >= admitted) continue;
      let time = this.activity.get(name);
      if (latest.deleted) {
        if (listed && !listed.has(name)) continue;
        // A listed ref may have been recreated before the activity feed caught up.
        if (time === undefined || (listed && time < range.min))
          time = latest.time;
      }
      if (
        time !== undefined &&
        time >= range.min &&
        (!this.snapshot.reverse || time <= range.max)
      )
        candidates.push([name, time]);
    }
    return candidates;
  }
  private activityNeeded(
    range: { min: number; max: number },
    branches?: Branch[],
  ) {
    if (
      this.snapshot.discoveryError ||
      (this.snapshot.reverse && this.nextPage > 0)
    )
      return false;
    // Keep reading at the inclusive boundary: a later page can contain a
    // creation or push tied with a deletion that is currently filtered out.
    return (
      (this.activityNext && this.oldestActivity >= range.min) ||
      this.activityCandidates(range, branches).length > 0
    );
  }
  private async discoverActive(signal: AbortSignal) {
    if (this.discoveryTask && !this.discoveryTask.signal.aborted)
      return this.discoveryTask.promise;
    const task = { signal, promise: this.performDiscovery(signal) };
    this.discoveryTask = task;
    try {
      await task.promise;
    } finally {
      if (this.discoveryTask === task) this.discoveryTask = null;
    }
  }
  private async performDiscovery(signal: AbortSignal) {
    const range = this.historyRange();
    if (!range || !this.activityNeeded(range)) return;
    try {
      // One metadata page and at most three independent histories per batch.
      if (this.activityNext && this.oldestActivity >= range.min) {
        const result = await branchActivityPage(
          this.snapshot.repo,
          this.activityCursor,
          this.token,
          signal,
        );
        this.current(signal);
        if (!Array.isArray(result.data))
          throw new HistoryError({ key: 'branch.activityUnavailable' });
        if (
          result.next &&
          (!result.nextCursor ||
            result.nextCursor === this.activityCursor ||
            this.activityRequested.has(result.nextCursor))
        )
          throw new HistoryError({ key: 'branch.activityPagination' });
        this.activityRequested.add(this.activityCursor ?? '');
        this.activityCursor = result.nextCursor;
        this.activityNext = result.next;
        for (const event of result.data) {
          const time = Date.parse(event.timestamp);
          if (!Number.isFinite(time)) continue;
          this.oldestActivity = Math.min(this.oldestActivity, time);
          const deleted = event.activity_type === 'branch_deletion';
          if (
            !event.ref.startsWith('refs/heads/') ||
            (!deleted &&
              ![
                'push',
                'pr_merge',
                'merge_queue_merge',
                'force_push',
                'branch_creation',
              ].includes(event.activity_type))
          )
            continue;
          const name = event.ref.slice('refs/heads/'.length);
          const latest = this.latestActivity.get(name);
          // Activity is newest first. A same-time live event means deletion
          // is not conclusive, even if the two events are on different pages.
          if (!latest) this.latestActivity.set(name, { time, deleted });
          else if (time === latest.time && !deleted) latest.deleted = false;
          if (!deleted)
            this.activity.set(
              name,
              Math.max(this.activity.get(name) ?? -Infinity, time),
            );
        }
      }
      const candidates = this.activityCandidates(range)
        .sort(
          ([a, aTime], [b, bTime]) =>
            // Deletion-only fallback work must not displace live activity.
            Number(this.activity.has(b)) - Number(this.activity.has(a)) ||
            bTime - aTime,
        )
        .slice(0, 3);
      const results = await Promise.allSettled(
        candidates.map(async ([name]) => {
          const refreshVersion = this.snapshot.refreshVersion;
          let ref: Branch | null | undefined;
          try {
            ref =
              this.snapshot.branches.find((branch) => branch.name === name) ??
              (await branchByName(
                this.snapshot.repo,
                name,
                this.token,
                signal,
              ));
            this.current(signal);
            if (ref) {
              if (!this.acceptRef(ref, refreshVersion)) return;
              this.addRefs([ref]);
              if (!this.commits.has(ref.commit.sha)) {
                const result = await this.fetchCommits(
                  ref.commit.sha,
                  1,
                  signal,
                  range.min,
                );
                this.current(signal);
                if (!this.acceptRef(ref, refreshVersion)) return;
                // A fresh push of an ancient head must not inject that old history.
                const recent = result.data.filter(
                  (commit) =>
                    !Number.isFinite(commitTime(commit)) ||
                    commitTime(commit) >= range.min,
                );
                for (const commit of recent) this.sideCommits.add(commit.sha);
                this.integrate(recent);
              }
            }
            // An empty since-filtered page is deferred, not permanently forgotten.
            // Reconsider it when exploration reaches an older date window.
            this.current(signal);
            this.admitted.set(
              name,
              !ref || this.commits.has(ref.commit.sha) ? -Infinity : range.min,
            );
          } catch (error) {
            if (
              !signal.aborted &&
              !accessFailure(error) &&
              refreshVersion !== this.snapshot.refreshVersion &&
              (!ref || !this.acceptRef(ref, refreshVersion))
            )
              return;
            throw error;
          }
        }),
      );
      const failed = results.find((result) => result.status === 'rejected');
      if (failed?.status === 'rejected') throw failed.reason;
    } catch (error) {
      if (signal.aborted) return;
      this.publish({
        discoveryError: (error as Error).message,
        discoveryErrorMessage: historyErrorDetail(error),
        discoveryRetryAt:
          error instanceof GitHubError ? error.retryAt || null : null,
      });
    }
    if (!signal.aborted) this.integrate([]);
  }
  retryDiscovery = async () => {
    if (
      this.snapshot.busy ||
      this.snapshot.error ||
      !this.snapshot.meta ||
      (this.snapshot.discoveryRetryAt || 0) > Date.now()
    )
      return;
    this.publish({ discoveryError: '', discoveryRetryAt: null });
    await this.run((signal) => this.discoverActive(signal));
  };
  private addRefs(refs: Branch[]) {
    const branches = new Map(this.snapshot.branches.map((b) => [b.name, b]));
    let changed = false;
    for (const ref of refs)
      if (branches.get(ref.name)?.commit.sha !== ref.commit.sha) {
        branches.set(ref.name, ref);
        changed = true;
      }
    if (changed) this.publish({ branches: [...branches.values()] });
  }
  private acceptRef(ref: Branch, refreshVersion: number) {
    // A completed refresh supersedes lookups that started against older refs.
    if (refreshVersion === this.snapshot.refreshVersion) return true;
    const current = this.snapshot.branches.find(
      (branch) => branch.name === ref.name,
    );
    if (current?.commit.sha === ref.commit.sha) return true;
    if (!current) {
      this.deletedRefs.add(ref.name);
      this.activity.delete(ref.name);
      this.admitted.set(ref.name, -Infinity);
    }
    return false;
  }
  private async fetchRefs(
    signal: AbortSignal,
    pending?: ReturnType<typeof branchesPage>,
  ) {
    const refreshVersion = this.snapshot.refreshVersion;
    const result = await (pending ??
      branchesPage(this.snapshot.repo, this.refsPage + 1, this.token, signal));
    this.current(signal);
    if (refreshVersion !== this.snapshot.refreshVersion) return;
    if (!Array.isArray(result.data))
      throw new HistoryError({ key: 'branch.invalidList' });
    this.refsPage++;
    this.refsNext = result.next;
    if (!result.next) this.catalogComplete = true;
    // Ref pagination enriches labels/picker choices without fetching any commits.
    this.addRefs(
      result.data.filter(
        (ref) => ref.name !== this.snapshot.base || !this.started,
      ),
    );
  }
  refresh = (
    cycle?: DebugCycle,
    kind: 'manual' | 'auto' | 'recheck' = 'manual',
  ): Promise<HistoryRefresh> => {
    if (this.refreshing) {
      debug.cache('other', cycle, 'shared');
      return this.refreshing;
    }
    if (this.restoreController && !this.restoreController.signal.aborted)
      return Promise.resolve({});
    // Boundary, activity and picker loads stay busy while a request is slow or
    // stalled. They are checked against refreshVersion, so they must not hold
    // back ref sync; only an unestablished base traversal does.
    if (!this.snapshot.meta || this.loadingBase) return Promise.resolve({});
    if (this.snapshot.retryAt && this.snapshot.retryAt > Date.now())
      return Promise.resolve({
        error: this.snapshot.error,
        ...(this.snapshot.errorMessage
          ? { errorMessage: this.snapshot.errorMessage }
          : {}),
        retryAt: this.snapshot.retryAt,
      });
    if (!this.started) {
      if (!this.snapshot.error) return Promise.resolve({});
      const generation = this.generation,
        task = this.retry()
          .then(() =>
            generation === this.generation
              ? {
                  error: this.snapshot.error || undefined,
                  ...(this.snapshot.errorMessage
                    ? { errorMessage: this.snapshot.errorMessage }
                    : {}),
                  retryAt: this.snapshot.retryAt || undefined,
                }
              : {},
          )
          .finally(() => {
            if (this.refreshing === task) this.refreshing = null;
          });
      this.refreshing = task;
      return task;
    }
    if (this.pendingRestore) {
      const task = this.restoreBase(this.pendingRestore.branch)
        .then((generation) =>
          generation === this.generation
            ? {
                error: this.snapshot.error || undefined,
                ...(this.snapshot.errorMessage
                  ? { errorMessage: this.snapshot.errorMessage }
                  : {}),
                retryAt: this.snapshot.retryAt || undefined,
              }
            : {},
        )
        .finally(() => {
          if (this.refreshing === task) this.refreshing = null;
        });
      this.refreshing = task;
      return task;
    }
    const generation = this.generation;
    const task = this.refreshCurrent(cycle, kind).finally(() => {
      if (this.refreshing === task) this.refreshing = null;
    });
    this.refreshing = task;
    return task.then((result) =>
      generation === this.generation ? result : {},
    );
  };
  private async refreshCurrent(
    cycle: DebugCycle | undefined,
    kind: 'manual' | 'auto' | 'recheck',
  ): Promise<HistoryRefresh> {
    const reader =
      this.refreshReader ?? (this.refreshReader = new GitHubReader(this.token));
    const signal = reader.controller.signal,
      repo = this.snapshot.repo;
    debug.bind(signal, cycle);
    try {
      const meta = (await reader.get<Meta>(`/repos/${repo}`)).data;
      signal.throwIfAborted();
      if (typeof meta.private === 'boolean')
        this.onRepositoryMetadata?.(repo, meta.private, false);
      const pushed =
        typeof meta.pushed_at === 'string' ? meta.pushed_at : undefined;
      // Anonymous 304 responses still consume the rate limit. An automatic cycle
      // stops here until the repository reports a push; manual refresh reads everything.
      if (
        kind === 'auto' &&
        this.anonymous &&
        pushed !== undefined &&
        pushed === this.syncedPush &&
        !this.branchScan
      ) {
        if (this.snapshot.refreshError) this.publish({ refreshError: '' });
        return { repository: 'unchanged' };
      }
      const scan = this.branchScan ?? {
        page: 1,
        refs: new Map<string, Branch>(),
      };
      this.branchScan = scan;
      let complete = false;
      for (let count = 0; count < 3; count++) {
        const result = await reader.get<Branch[]>(
          `/repos/${repo}/branches?per_page=100&page=${scan.page}`,
          false,
          undefined,
          true,
        );
        signal.throwIfAborted();
        if (!Array.isArray(result.data))
          throw new HistoryError({ key: 'branch.invalidRefresh' });
        for (const ref of result.data) scan.refs.set(ref.name, ref);
        scan.page++;
        if (!result.next) {
          complete = true;
          break;
        }
      }
      if (!complete) {
        this.publish({
          refreshError: '',
          refreshNotice: { key: 'branch.partialList' },
        });
        return { repository: 'changed' };
      }
      const previous = new Map(
        this.snapshot.branches.map((ref) => [ref.name, ref]),
      );
      const pinned = this.snapshot.reverse && this.nextPage > 0;
      const changed = [...scan.refs.values()].filter(
        (ref) =>
          (ref.name === this.snapshot.base ||
            previous.has(ref.name) ||
            this.catalogComplete ||
            this.latestActivity.get(ref.name)?.deleted) &&
          previous.get(ref.name)?.commit.sha !== ref.commit.sha,
      );
      const results = await Promise.allSettled(
        changed
          .filter((ref) => !(pinned && ref.name === this.snapshot.base))
          .map(async (ref) => {
            if (this.commits.has(ref.commit.sha)) {
              debug.cache('commits', cycle);
              return [] as Commit[];
            }
            const since =
              ref.name === this.snapshot.base
                ? undefined
                : this.historyRange()?.min;
            const result = await this.fetchCommits(
              ref.commit.sha,
              1,
              signal,
              since,
            );
            signal.throwIfAborted();
            const data = result.data.filter(
              (commit) =>
                since === undefined ||
                !Number.isFinite(commitTime(commit)) ||
                commitTime(commit) >= since,
            );
            return data;
          }),
      );
      signal.throwIfAborted();
      const failed = results.find((result) => result.status === 'rejected');
      if (failed?.status === 'rejected') throw failed.reason;
      for (const result of results)
        if (result.status === 'fulfilled')
          for (const commit of result.value)
            if (!this.commits.has(commit.sha))
              this.commits.set(commit.sha, commit);
      const refs = [...scan.refs.values()];
      const base = scan.refs.get(this.snapshot.base);
      if (base && !pinned) this.historyHead = base.commit.sha;
      const refsChanged =
        refs.length !== previous.size ||
        refs.some(
          (ref) => previous.get(ref.name)?.commit.sha !== ref.commit.sha,
        );
      const headMoved = refs.some((ref) => {
        const known = previous.get(ref.name);
        return !!known && known.commit.sha !== ref.commit.sha;
      });
      const patch: Partial<HistorySnapshot> = {
        refreshVersion: this.snapshot.refreshVersion + 1,
        meta:
          meta.default_branch !== this.snapshot.meta?.default_branch
            ? meta
            : this.snapshot.meta,
        baseHead: this.historyHead,
        ...(refsChanged ? { branches: refs } : {}),
        refreshError: '',
        refreshNotice: base ? null : { key: 'branch.deleted' },
      };
      const removed = [...previous.values()].filter(
        (ref) => !scan.refs.has(ref.name),
      );
      for (const { name } of removed) {
        this.deletedRefs.add(name);
        this.activity.delete(name);
        this.admitted.set(name, -Infinity);
      }
      for (const name of scan.refs.keys())
        if (this.deletedRefs.delete(name)) this.admitted.delete(name);
      this.catalogComplete = true;
      this.refsPage = scan.page - 1;
      this.refsNext = false;
      this.branchScan = null;
      // Full cache cleanup requires every branch and parent to be known.
      const { reachable, partial } = commitAncestry(
        this.commits,
        refs.map((ref) => ref.commit.sha),
      );
      if (!partial && base && !pinned) {
        for (const sha of this.commits.keys())
          if (!reachable.has(sha)) {
            this.commits.delete(sha);
            this.sideCommits.delete(sha);
          }
      } else if (base) patch.refreshNotice = { key: 'branch.partialAncestry' };
      if (partial && base && !pinned && removed.length) {
        // Retire deleted paths even when another catalog head or parent is unknown.
        // Prior heads of surviving refs protect their cached history across gaps.
        const surviving = [...previous.values()].filter((ref) =>
          scan.refs.has(ref.name),
        );
        const protectedCommits = commitAncestry(
          this.commits,
          [...refs, ...surviving].map((ref) => ref.commit.sha),
        ).reachable;
        const retired = commitAncestry(
          this.commits,
          removed.map((ref) => ref.commit.sha),
          protectedCommits,
        );
        for (const sha of retired.reachable) {
          this.commits.delete(sha);
          this.sideCommits.delete(sha);
        }
      }
      this.integrate([], patch, cycle);
      // Branch and Actions responses can lag behind a push. Trust a push time only
      // after a second full refresh has seen the same value.
      // A recheck reads branches only, so it does not count as that second read.
      if (kind !== 'recheck') {
        this.syncedPush =
          pushed !== undefined && pushed === this.seenPush ? pushed : undefined;
        this.seenPush = pushed;
      }
      return { repository: 'changed', ...(headMoved ? { headMoved } : {}) };
    } catch (error) {
      if (signal.aborted) {
        if (cycle) cycle.cancelled = true;
        return {};
      }
      const message = (error as Error).message,
        retryAt = error instanceof GitHubError ? error.retryAt : undefined;
      const errorMessage = historyErrorDetail(error);
      this.publish({
        refreshError: message,
        refreshErrorMessage: errorMessage,
      });
      return {
        error: message,
        ...(errorMessage ? { errorMessage } : {}),
        retryAt,
      };
    }
  }
  private async initialBase(
    requested: string | undefined,
    signal: AbortSignal,
  ) {
    const saved = this.branchSelections?.get(this.snapshot.repo);
    for (const name of new Set([branchName(requested), saved])) {
      if (!name) continue;
      let ref = this.snapshot.branches.find((branch) => branch.name === name);
      if (!ref && this.refsNext) {
        ref =
          (await branchByName(this.snapshot.repo, name, this.token, signal)) ??
          undefined;
        this.current(signal);
        if (ref) this.addRefs([ref]);
      }
      if (ref) return ref.name;
      if (name === saved)
        this.branchSelections?.forget(this.snapshot.repo, name);
    }
    for (const name of new Set([
      'main',
      'master',
      this.snapshot.meta?.default_branch || '',
    ])) {
      if (
        !name ||
        this.snapshot.branches.some((branch) => branch.name === name)
      )
        continue;
      if (this.refsNext) {
        const ref = await branchByName(
          this.snapshot.repo,
          name,
          this.token,
          signal,
        );
        this.current(signal);
        this.checkedRefs.set(name, ref);
        if (ref) this.addRefs([ref]);
      }
    }
    return preferredBranch(
      this.snapshot.branches,
      this.snapshot.meta?.default_branch || '',
    );
  }
  open = async (
    value: string,
    token = this.token,
    cycle?: DebugCycle,
    requested?: string,
  ) => {
    let repo: string;
    try {
      repo = parseRepo(value);
    } catch (e) {
      this.publish({
        error: (e as Error).message,
        errorMessage: { key: 'monitor.invalidRepository' },
      });
      return;
    }
    this.clear();
    this.requestedBranch = branchName(requested);
    this.debugInitial = cycle;
    this.token = token;
    this.refsNext = true;
    this.publish({ repo });
    await this.run(async (signal) => {
      // The first branch page does not depend on repository metadata; request both at once.
      // It has its own controller: a repository failure ends this task, after which
      // the task's signal is no longer tracked and could not cancel the request.
      const early = new AbortController(),
        stop = () => early.abort();
      signal.addEventListener('abort', stop, { once: true });
      debug.bind(early.signal, this.debugInitial);
      const refs = branchesPage(repo, 1, this.token, early.signal);
      // A repository error below is reported instead of this request's own failure.
      refs
        .catch(() => {})
        .finally(() => signal.removeEventListener('abort', stop));
      let meta: Meta;
      try {
        meta = (await github<Meta>(`/repos/${repo}`, this.token, signal)).data;
      } catch (error) {
        stop();
        throw error;
      }
      this.current(signal);
      if (typeof meta.private === 'boolean')
        this.onRepositoryMetadata?.(repo, meta.private, true);
      this.seenPush =
        typeof meta.pushed_at === 'string' ? meta.pushed_at : undefined;
      this.publish({ meta, base: meta.default_branch });
      await this.fetchRefs(signal, refs);
      const base = await this.initialBase(this.requestedBranch, signal);
      this.current(signal);
      this.initialResolved = true;
      this.publish({ base });
      await this.start(signal);
    });
  };
  chooseBase = async (name: string) => {
    this.restoreController?.abort();
    this.pendingRestore = null;
    this.initialResolved = true;
    if (name === this.snapshot.base) return;
    this.resetTraversal();
    this.publish({
      base: name,
      baseHead: '',
      refreshError: '',
      refreshNotice: null,
      commits: [],
      frontiers: [],
      pendingSources: [],
      busy: false,
      error: '',
      retryAt: null,
      discoveryError: '',
      discoveryRetryAt: null,
    });
    await this.run((signal) => this.start(signal));
  };
  restoreBase = async (requested?: string) => {
    this.restoreController?.abort();
    if (!this.started)
      return this.open(this.snapshot.repo, this.token, undefined, requested);
    this.pendingRestore = { branch: requested };
    const controller = new AbortController();
    this.restoreController = controller;
    try {
      const name = await this.initialBase(requested, controller.signal);
      this.current(controller.signal);
      this.restoreController = null;
      this.publish({ error: '', retryAt: null });
      const task = this.chooseBase(name),
        generation = this.generation;
      await task;
      return generation;
    } catch (error) {
      if (!controller.signal.aborted) {
        this.publish({
          error: (error as Error).message,
          errorMessage: historyErrorDetail(error),
          retryAt: error instanceof GitHubError ? error.retryAt || null : null,
        });
        return this.generation;
      }
    } finally {
      if (this.restoreController === controller) this.restoreController = null;
    }
  };
  setDirection = async (reverse: boolean) => {
    if (reverse === this.snapshot.reverse) return;
    this.resetTraversal();
    this.publish({
      reverse,
      baseHead: '',
      refreshError: '',
      refreshNotice: null,
      commits: [],
      frontiers: [],
      pendingSources: [],
      busy: false,
      error: '',
      retryAt: null,
      discoveryError: '',
      discoveryRetryAt: null,
    });
    if (this.snapshot.meta) await this.run((signal) => this.start(signal));
  };
  private async checkRankedRefs(signal: AbortSignal) {
    const names = Object.keys(this.pulls.counts).sort(
      (a, b) =>
        this.pulls.counts[b] - this.pulls.counts[a] || a.localeCompare(b),
    );
    let checked = 0,
      valid = 0;
    for (const name of names) {
      if (valid >= RECOMMENDATION_LIMIT) break;
      if (this.snapshot.branches.some((b) => b.name === name)) {
        valid++;
        continue;
      }
      if (this.checkedRefs.has(name)) {
        if (this.checkedRefs.get(name)) valid++;
        continue;
      }
      if (!this.refsNext) {
        this.checkedRefs.set(name, null);
        continue;
      }
      if (checked >= 5) break;
      const refreshVersion = this.snapshot.refreshVersion;
      const ref = await branchByName(
        this.snapshot.repo,
        name,
        this.token,
        signal,
      );
      this.current(signal);
      checked++;
      if (ref && !this.acceptRef(ref, refreshVersion)) continue;
      this.checkedRefs.set(name, ref);
      if (ref) {
        valid++;
        this.addRefs([ref]);
      }
      if (valid >= RECOMMENDATION_LIMIT) break;
    }
  }
  loadRecommendations = async () => {
    if (
      !this.snapshot.meta ||
      this.snapshot.ranking.busy ||
      this.snapshot.ranking.complete ||
      (this.snapshot.ranking.retryAt || 0) > Date.now()
    )
      return;
    const controller = new AbortController();
    this.rankingController = controller;
    this.publish({
      ranking: {
        ...this.snapshot.ranking,
        busy: true,
        error: null,
        retryAt: null,
      },
    });
    try {
      for (let i = 0; i < 3 && this.pullsNext; i++) {
        const result = await closedPullsPage(
          this.snapshot.repo,
          this.pullPage + 1,
          this.token,
          controller.signal,
        );
        this.current(controller.signal);
        this.pullPage++;
        const cutoff = this.pulls.add(result.data);
        this.pullsNext = result.next && !cutoff;
        this.publish({
          ranking: {
            ...this.snapshot.ranking,
            counts: { ...this.pulls.counts },
            scanned: this.pulls.scanned,
          },
        });
      }
      await this.checkRankedRefs(controller.signal);
      const names = Object.keys(this.pulls.counts).sort(
        (a, b) =>
          this.pulls.counts[b] - this.pulls.counts[a] || a.localeCompare(b),
      );
      let valid = 0,
        unverified = false;
      for (const name of names) {
        if (valid >= RECOMMENDATION_LIMIT) break;
        if (this.snapshot.branches.some((b) => b.name === name)) {
          valid++;
          continue;
        }
        if (!this.checkedRefs.has(name)) {
          unverified = true;
          break;
        }
      }
      this.publish({
        ranking: {
          ...this.snapshot.ranking,
          complete: !this.pullsNext && !unverified,
        },
      });
    } catch (e) {
      if (!controller.signal.aborted)
        this.publish({
          ranking: {
            ...this.snapshot.ranking,
            error:
              e instanceof GitHubError && e.status === 403 && !e.retryAt
                ? { key: 'branch.rankingPermission' }
                : (historyErrorDetail(e) ?? {
                    key: 'branch.rankingError',
                    params: { detail: (e as Error).message },
                  }),
            retryAt: e instanceof GitHubError ? e.retryAt || null : null,
          },
        });
    } finally {
      if (this.rankingController === controller && !controller.signal.aborted)
        this.publish({ ranking: { ...this.snapshot.ranking, busy: false } });
    }
  };
  findBranch = async (name: string) => {
    const known = this.snapshot.branches.find((b) => b.name === name);
    if (known) {
      await this.chooseBase(name);
      return true;
    }
    this.searchController?.abort();
    const controller = new AbortController();
    this.searchController = controller;
    this.publish({ branchSearch: { busy: true, error: null } });
    try {
      const refreshVersion = this.snapshot.refreshVersion;
      const ref = await branchByName(
        this.snapshot.repo,
        name,
        this.token,
        controller.signal,
      );
      this.current(controller.signal);
      if (!ref || !this.acceptRef(ref, refreshVersion)) {
        this.publish({
          branchSearch: {
            busy: false,
            error: { key: 'branch.exactMissing' },
          },
        });
        return false;
      }
      this.addRefs([ref]);
      await this.chooseBase(ref.name);
      this.current(controller.signal);
      return true;
    } catch (e) {
      if (!controller.signal.aborted)
        this.publish({
          branchSearch: {
            busy: false,
            error: historyErrorDetail(e) ?? {
              key: 'branch.searchError',
              params: { detail: (e as Error).message },
            },
          },
        });
      return false;
    } finally {
      if (this.searchController === controller && !controller.signal.aborted)
        this.publish({
          branchSearch: { ...this.snapshot.branchSearch, busy: false },
        });
    }
  };
  loadBranches = async () => {
    if (this.snapshot.busy || !this.snapshot.meta || !this.refsNext) return;
    this.retryRefs = true;
    await this.run((signal) => this.fetchRefs(signal), false);
    if (!this.snapshot.error) this.retryRefs = false;
  };
  private async fetchSource(source: string, signal: AbortSignal) {
    try {
      if (source === 'activity') {
        await this.discoverActive(signal);
        return;
      }
      if (source.startsWith('page:')) {
        if (source !== `page:${this.nextPage}` || this.nextPage < 1) return;
        const result = await this.fetchCommits(
          this.historyHead,
          this.nextPage,
          signal,
        );
        this.current(signal);
        this.nextPage--;
        this.forwardWindow = result.data;
        this.integrate(result.data);
      } else {
        if (this.commits.has(source)) return;
        const result = await this.fetchCommits(source, 1, signal);
        this.current(signal);
        if (
          this.snapshot.frontiers.some((frontier) =>
            frontier.sources.includes(source),
          )
        ) {
          if (
            !result.data.some((commit) => commit.sha === source) &&
            !this.commits.has(source)
          )
            throw new Error(
              'GitHub did not return the requested commit. Retry to continue this branch.',
            );
          if (this.snapshot.reverse)
            for (const commit of result.data) this.sideCommits.add(commit.sha);
          this.integrate(result.data);
        }
      }
      this.failedSources.delete(source);
    } catch (error) {
      if (
        !signal.aborted &&
        !accessFailure(error) &&
        source !== 'activity' &&
        !source.startsWith('page:') &&
        !this.snapshot.frontiers.some((frontier) =>
          frontier.sources.includes(source),
        )
      ) {
        this.failedSources.delete(source);
        return;
      }
      if (!signal.aborted) this.failedSources.add(source);
      throw error;
    }
  }
  private scheduleSource(source: string) {
    const existing = this.sourceTasks.get(source);
    if (existing) return existing;
    const generation = this.generation;
    // Register accepted work before run() publishes; subscribers can re-enter here.
    const task = Promise.resolve()
      .then(() => {
        if (generation === this.generation)
          return this.run((signal) => this.fetchSource(source, signal), false);
      })
      .finally(() => {
        if (this.sourceTasks.get(source) === task) {
          this.sourceTasks.delete(source);
          // A response can leave the same cursor unresolved (notably activity pages).
          // Notify after cleanup so the viewport can schedule its continuation again.
          this.publish({ pendingSources: [...this.sourceTasks.keys()] });
        }
      });
    this.sourceTasks.set(source, task);
    this.publish({ pendingSources: [...this.sourceTasks.keys()] });
    return task;
  }
  loadMore = async (sources?: string[]) => {
    if (
      this.snapshot.error ||
      !this.snapshot.meta ||
      !this.started ||
      !this.snapshot.more
    )
      return;
    const generation = this.generation;
    const pending = new Set(
      this.snapshot.frontiers.flatMap((frontier) => frontier.sources),
    );
    // Capture all visible cursors now. The pool preserves them even after scrolling.
    const targets = [...new Set(sources?.length ? sources : pending)].filter(
      (source) => pending.has(source),
    );
    await Promise.all(targets.map((source) => this.scheduleSource(source)));
    if (
      generation !== this.generation ||
      this.snapshot.error ||
      targets.includes('activity')
    )
      return;
    const range = this.historyRange();
    if (range && this.activityNeeded(range))
      await this.scheduleSource('activity');
  };
  retry = async () => {
    if (this.restoreController && !this.restoreController.signal.aborted)
      return;
    if (this.snapshot.busy || (this.snapshot.retryAt || 0) > Date.now()) return;
    if (this.pendingRestore) {
      await this.restoreBase(this.pendingRestore.branch);
      return;
    }
    if (!this.snapshot.meta) {
      await this.open(
        this.snapshot.repo,
        this.token,
        undefined,
        this.requestedBranch,
      );
      return;
    }
    this.publish({ error: '', retryAt: null });
    if (this.retryRefs) {
      await this.run((signal) => this.fetchRefs(signal), false);
      if (!this.snapshot.error) this.retryRefs = false;
      return;
    }
    if (!this.started) {
      await this.run(async (signal) => {
        if (!this.initialResolved) {
          const base = await this.initialBase(this.requestedBranch, signal);
          this.current(signal);
          this.initialResolved = true;
          this.publish({ base });
        }
        await this.start(signal);
      }, false);
      return;
    }
    await this.loadMore(
      this.failedSources.size ? [...this.failedSources] : undefined,
    );
  };
}
