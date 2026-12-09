import { debug, type DebugCycle } from '../shared/debug/debug';
import { GitHubError } from '../shared/github/api';
import { GitHubReader } from '../shared/github/GitHubReader';
import {
  actionSummary,
  activeRun,
  attempt,
  newerRun,
  type TagInfo,
  type ReleaseInfo,
  type ActionRun,
  type ActionJob,
  type JobInfo,
  type CommitInfo,
} from '../shared/github/CommitInfo';
import {
  productionDeploymentPage,
  type ProductionDeployment,
} from '../shared/github/productionDeployments';
import type { RefreshResult } from '../shared/refresh/RefreshLoop';
type Kind = 'tags' | 'releases' | 'actions';
export type InfoSnapshot = {
  repo: string;
  selected: string;
  bySha: ReadonlyMap<string, CommitInfo>;
  jobs: ReadonlyMap<number, JobInfo>;
  checked: ReadonlySet<string>;
  errors: Record<string, string>;
  busy: boolean;
  more: boolean;
  retryAt: number;
};
const empty = (): InfoSnapshot => ({
  repo: '',
  selected: '',
  bySha: new Map(),
  jobs: new Map(),
  checked: new Set(),
  errors: {},
  busy: false,
  more: false,
  retryAt: 0,
});
// About twelve full API pages of cold Actions records per pane. A job row,
// run or lookup membership each consumes budget; protected data is additional.
export const COLD_ACTION_RECORD_LIMIT = 1200;

export class CommitInfoStore {
  private state = empty();
  private listeners = new Set<() => void>();
  private reader = new GitHubReader('');
  private tags = new Map<string, TagInfo>();
  private releases = new Map<number, ReleaseInfo>();
  private deployments = new Map<number, ProductionDeployment>();
  private deploymentPages = 0;
  private moreDeployments = true;
  private runs = new Map<number, ActionRun>();
  private jobs = new Map<number, JobInfo>();
  private seenCatalog = {
    tags: new Set<string>(),
    releases: new Set<string>(),
  };
  private scanning = { tags: false, releases: false };
  private loadedPages = { tags: 1, releases: 1 };
  private catalogEnd = { tags: Infinity, releases: Infinity };
  private recentRuns = new Set<number>();
  private releaseRefs = new Map<string, { revision: number; sha: string }>();
  private next: Record<Kind, number> = { tags: 1, releases: 1, actions: 1 };
  private selected = '';
  private visible: string[] = [];
  private batch: Promise<RefreshResult> | null = null;
  private lookups = new Map<string, Promise<void>>();
  private jobRequests = new Map<string, Promise<void>>();
  private checked = new Set<string>();
  private lookupNext = new Map<string, number>();
  private lookupSeen = new Map<string, Set<number>>();
  private fingerprint = '';
  private catalogPages = new Map<string, string>();
  private catalogRevision = 0;
  private resolvedRevision = -1;
  private triedTags = new Set<string>();
  private needsReleaseResolution() {
    return [...this.releases.values()].some(
      (release) =>
        !this.tags.has(release.tag_name) &&
        (this.resolvedRevision !== this.catalogRevision ||
          !this.triedTags.has(release.tag_name)),
    );
  }
  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  };
  getSnapshot = () => this.state;
  private removeRun(id: number) {
    this.runs.delete(id);
    this.jobs.delete(id);
    this.recentRuns.delete(id);
    const run = `run:${id}`,
      jobs = `jobs:${id}`;
    if (run in this.state.errors || jobs in this.state.errors) {
      const errors = { ...this.state.errors };
      delete errors[run];
      delete errors[jobs];
      this.state = { ...this.state, errors };
    }
  }
  private trimActions() {
    let total = this.runs.size + this.checked.size + this.lookupNext.size;
    for (const jobs of this.jobs.values()) total += 1 + jobs.jobs.length;
    for (const seen of this.lookupSeen.values()) total += 1 + seen.size;
    if (total <= COLD_ACTION_RECORD_LIMIT) return false;

    const keep = new Set([
      this.selected,
      ...this.visible,
      ...this.lookups.keys(),
    ]);
    const pendingJobs = new Set<number>();
    for (const key of this.jobRequests.keys())
      pendingJobs.add(Number(key.split(':', 1)[0]));
    for (const run of this.runs.values())
      if (
        activeRun(run) ||
        this.recentRuns.has(run.id) ||
        pendingJobs.has(run.id)
      )
        keep.add(run.head_sha);

    // Evict whole SHA groups, in insertion order, rather than keeping a
    // misleading subset of a commit's runs or resuming with a missing prefix.
    const cold = new Map<string, { cost: number; ids: number[] }>();
    let records = 0;
    const add = (sha: string, cost: number, id?: number) => {
      if (keep.has(sha)) return;
      let group = cold.get(sha);
      if (!group) {
        group = { cost: 0, ids: [] };
        cold.set(sha, group);
      }
      group.cost += cost;
      records += cost;
      if (id !== undefined) group.ids.push(id);
    };
    for (const sha of this.checked) {
      // Negative lookups consume budget too, but need not displace run data first.
      if (!keep.has(sha)) add(sha, 1);
    }
    for (const run of this.runs.values()) {
      const jobs = this.jobs.get(run.id);
      add(run.head_sha, 1 + (jobs ? 1 + jobs.jobs.length : 0), run.id);
    }
    for (const [sha, seen] of this.lookupSeen) add(sha, 1 + seen.size);
    for (const sha of this.lookupNext.keys()) add(sha, 1);
    let changed = false;
    for (const [sha, group] of cold) {
      if (records <= COLD_ACTION_RECORD_LIMIT) break;
      for (const id of group.ids) this.removeRun(id);
      this.checked.delete(sha);
      this.lookupNext.delete(sha);
      this.lookupSeen.delete(sha);
      records -= group.cost;
      changed = true;
    }
    return changed;
  }
  private publish() {
    this.trimActions();
    const fingerprint = JSON.stringify([
      [...this.tags],
      [...this.releases],
      [...this.deployments],
      [...this.runs],
      [...this.jobs],
    ]);
    let bySha = this.state.bySha;
    if (fingerprint !== this.fingerprint) {
      this.fingerprint = fingerprint;
      const map = new Map<string, CommitInfo>();
      const get = (sha: string) => {
        let value = map.get(sha);
        if (!value) {
          value = {
            tags: [],
            releases: [],
            deployments: [],
            runs: [],
            actions: null,
          };
          map.set(sha, value);
        }
        return value;
      };
      for (const tag of this.tags.values()) get(tag.sha).tags.push(tag);
      for (const release of this.releases.values()) {
        const tag = this.tags.get(release.tag_name);
        if (tag) get(tag.sha).releases.push(release);
      }
      for (const deployment of this.deployments.values())
        get(deployment.sha).deployments.push(deployment);
      for (const run of this.runs.values()) get(run.head_sha).runs.push(run);
      for (const info of map.values())
        info.actions = actionSummary(info.runs, this.jobs);
      bySha = map;
    }
    const unresolved = this.needsReleaseResolution();
    const pendingJobs = [...this.runs.values()].some(
      (run) =>
        run.head_sha === this.selected &&
        activeRun(run) &&
        this.jobs.get(run.id)?.attempt === attempt(run) &&
        (this.jobs.get(run.id)?.next || 0) > 0,
    );
    this.state = {
      ...this.state,
      selected: this.selected,
      bySha,
      jobs: new Map(this.jobs),
      checked: new Set(this.checked),
      busy: !!this.batch || this.lookups.size > 0 || this.jobRequests.size > 0,
      more:
        !!this.state.repo &&
        (!!this.next.tags ||
          !!this.next.releases ||
          this.moreDeployments ||
          (!this.selected && !!this.next.actions) ||
          unresolved ||
          !!this.lookupNext.get(this.selected) ||
          pendingJobs),
      retryAt: this.reader.retryAt,
    };
    for (const fn of this.listeners) fn();
  }
  cancel = () => {
    this.reader.cancel();
  };
  open = async (repo: string, token: string, cycle?: DebugCycle) => {
    this.cancel();
    this.reader = new GitHubReader(token);
    this.tags.clear();
    this.releases.clear();
    this.deployments.clear();
    this.deploymentPages = 0;
    this.moreDeployments = true;
    this.runs.clear();
    this.jobs.clear();
    this.lookups.clear();
    this.jobRequests.clear();
    this.checked.clear();
    this.lookupNext.clear();
    this.lookupSeen.clear();
    this.selected = '';
    this.visible = [];
    this.batch = null;
    this.fingerprint = '';
    this.catalogPages.clear();
    this.catalogRevision = 0;
    this.resolvedRevision = -1;
    this.triedTags.clear();
    this.seenCatalog = { tags: new Set(), releases: new Set() };
    this.scanning = { tags: false, releases: false };
    this.loadedPages = { tags: 1, releases: 1 };
    this.catalogEnd = { tags: Infinity, releases: Infinity };
    this.recentRuns.clear();
    this.releaseRefs.clear();
    this.next = { tags: 1, releases: 1, actions: 1 };
    this.state = { ...empty(), repo };
    this.publish();
    if (repo) await this.refresh(false, undefined, cycle);
  };
  private async guard(
    kind: string,
    reader: GitHubReader,
    work: () => Promise<void>,
  ) {
    try {
      await work();
      if (reader === this.reader) {
        const errors = { ...this.state.errors };
        delete errors[kind];
        this.state = { ...this.state, errors };
      }
    } catch (error) {
      const run = /^(?:run|jobs):(\d+)$/.exec(kind);
      if (
        !reader.controller.signal.aborted &&
        reader === this.reader &&
        (!run || this.runs.has(Number(run[1])))
      )
        this.state = {
          ...this.state,
          errors: {
            ...this.state.errors,
            [kind]:
              error instanceof GitHubError &&
              error.status === 403 &&
              !error.retryAt
                ? `Needs ${kind === 'deployments' ? 'Deployments' : kind === 'actions' || kind.startsWith('jobs:') || kind.startsWith('run:') ? 'Actions' : 'Contents'}: Read-only.`
                : (error as Error).message,
          },
        };
    }
    if (reader === this.reader) this.publish();
  }
  private changedPage(key: string, data: unknown) {
    const value = JSON.stringify(data);
    if (this.catalogPages.get(key) === value) return false;
    this.catalogPages.set(key, value);
    this.catalogRevision++;
    return true;
  }
  private catalog(
    kind: 'tags' | 'releases',
    page: number,
    keys: string[],
    next: boolean,
  ) {
    if (page === 1) {
      this.seenCatalog[kind].clear();
      this.scanning[kind] = true;
    }
    for (const key of keys) this.seenCatalog[kind].add(key);
    // Release responses beyond a catalog's new end without forgetting how far
    // the user previously loaded (the catalog can grow again).
    if (!next) this.catalogEnd[kind] = page;
    else if (page >= this.catalogEnd[kind]) this.catalogEnd[kind] = Infinity;
    if (!next && this.scanning[kind]) {
      if (kind === 'tags') {
        for (const key of this.tags.keys())
          if (!this.seenCatalog.tags.has(key)) this.tags.delete(key);
      } else
        for (const key of this.releases.keys())
          if (!this.seenCatalog.releases.has(String(key)))
            this.releases.delete(key);
      this.scanning[kind] = false;
    }
  }
  private addTag(name: string, sha: string) {
    this.tags.set(name, {
      name,
      sha,
      url: `https://github.com/${this.state.repo}/tree/${encodeURIComponent(name)}`,
    });
  }
  private upsert(runs: ActionRun[]) {
    for (const run of runs) {
      const old = this.runs.get(run.id);
      if (!newerRun(old, run)) continue;
      if (old && attempt(old) !== attempt(run)) this.jobs.delete(run.id);
      if (run.status === 'completed') {
        const errors = { ...this.state.errors };
        delete errors[`jobs:${run.id}`];
        this.state = { ...this.state, errors };
      }
      const cached = this.jobs.get(run.id);
      if (
        run.status === 'completed' &&
        cached &&
        cached.jobs.some((job) => job.status !== 'completed')
      )
        this.jobs.set(run.id, { ...cached, complete: false });
      this.runs.set(run.id, run);
    }
  }
  private async page(
    kind: Kind,
    page: number,
    reader: GitHubReader,
    cycle?: DebugCycle,
  ) {
    const base = `/repos/${this.state.repo}`,
      path = kind === 'actions' ? `${base}/actions/runs` : `${base}/${kind}`;
    if (kind !== 'actions')
      this.loadedPages[kind] = Math.max(this.loadedPages[kind], page);
    // All loaded catalog pages and the first Actions page recur in refreshes.
    const retain = () =>
      kind === 'actions' ? page === 1 : page <= this.catalogEnd[kind];
    if (kind === 'tags') {
      const result = await reader.get<
        { name: string; commit: { sha: string } }[]
      >(`${path}?per_page=100&page=${page}`, false, cycle, false, retain);
      reader.controller.signal.throwIfAborted();
      if (!Array.isArray(result.data))
        throw new Error('Tag metadata is unavailable.');
      const changed = this.changedPage(`tags:${page}`, result.data);
      this.catalog(
        'tags',
        page,
        result.data.map((tag) => tag.name),
        result.next,
      );
      for (const tag of result.data) this.addTag(tag.name, tag.commit.sha);
      if (page > 1 || this.next.tags <= 1 || (page === 1 && changed))
        this.next.tags = result.next ? page + 1 : 0;
    } else if (kind === 'releases') {
      const result = await reader.get<ReleaseInfo[]>(
        `${path}?per_page=100&page=${page}`,
        false,
        cycle,
        false,
        retain,
      );
      reader.controller.signal.throwIfAborted();
      if (!Array.isArray(result.data))
        throw new Error('Release metadata is unavailable.');
      const changed = this.changedPage(`releases:${page}`, result.data);
      this.catalog(
        'releases',
        page,
        result.data.map((release) => String(release.id)),
        result.next,
      );
      for (const release of result.data) this.releases.set(release.id, release);
      if (page > 1 || this.next.releases <= 1 || (page === 1 && changed))
        this.next.releases = result.next ? page + 1 : 0;
    } else {
      const result = await reader.get<{ workflow_runs: ActionRun[] }>(
        `${path}?per_page=100&page=${page}`,
        false,
        cycle,
        false,
        retain,
      );
      reader.controller.signal.throwIfAborted();
      if (!Array.isArray(result.data.workflow_runs))
        throw new Error('Actions history is unavailable.');
      if (page === 1)
        this.recentRuns = new Set(
          result.data.workflow_runs.map((run) => run.id),
        );
      this.upsert(result.data.workflow_runs);
      if (page > 1 || this.next.actions <= 1)
        this.next.actions = result.next ? page + 1 : 0;
    }
  }
  private async versions(
    kind: 'tags' | 'releases',
    more: boolean,
    reader: GitHubReader,
    cycle?: DebugCycle,
  ) {
    if (more) {
      if (this.next[kind])
        await this.page(kind, this.next[kind], reader, cycle);
      return;
    }
    // Revalidate only catalog pages the user has loaded; details stay cached.
    for (let page = 1; page <= this.loadedPages[kind]; page++) {
      await this.page(kind, page, reader, cycle);
      if (!this.next[kind]) break;
    }
  }
  private async refreshDeployments(
    more: boolean,
    reader: GitHubReader,
    cycle?: DebugCycle,
  ) {
    const repo = this.state.repo;
    const first = more ? this.deploymentPages + 1 : 1;
    const last = more ? first : Math.max(1, this.deploymentPages);
    const deployments = more ? new Map(this.deployments) : new Map();
    let page = first;
    let next = false;
    for (; page <= last; page++) {
      const result = await productionDeploymentPage(repo, page, reader, cycle);
      reader.controller.signal.throwIfAborted();
      for (const deployment of result.deployments)
        deployments.set(deployment.id, deployment);
      next = result.next;
      if (!next) break;
    }
    this.deployments = deployments;
    this.deploymentPages = Math.min(page, last);
    this.moreDeployments = next;
  }
  private async refreshActiveRuns(reader: GitHubReader, cycle?: DebugCycle) {
    if (this.state.errors.actions) return;
    const active = [...this.runs.values()].filter(
      (run) => activeRun(run) && !this.recentRuns.has(run.id),
    );
    await Promise.all(
      active.map(({ id }) =>
        this.guard(`run:${id}`, reader, async () => {
          const result = await reader.get<ActionRun>(
            `/repos/${this.state.repo}/actions/runs/${id}`,
            false,
            cycle,
            false,
            () => {
              const current = this.runs.get(id);
              return (
                !!current && activeRun(current) && !this.recentRuns.has(id)
              );
            },
          );
          reader.controller.signal.throwIfAborted();
          if (result.data.id !== id)
            throw new Error('Workflow execution status is unavailable.');
          this.upsert([result.data]);
        }),
      ),
    );
  }
  private async resolveReleases(reader: GitHubReader, cycle?: DebugCycle) {
    if (this.resolvedRevision !== this.catalogRevision) {
      this.triedTags.clear();
      this.resolvedRevision = this.catalogRevision;
    }
    const names = [
        ...new Set(
          [...this.releases.values()].map((release) => release.tag_name),
        ),
      ]
        .filter(
          (name) =>
            !this.tags.has(name) &&
            (!this.triedTags.has(name) ||
              this.releaseRefs.get(name)?.revision === this.catalogRevision),
        )
        .slice(0, 8),
      base = `/repos/${this.state.repo}`;
    await Promise.all(
      names.map(async (name) => {
        try {
          const cached = this.releaseRefs.get(name);
          if (cached?.revision === this.catalogRevision) {
            debug.cache('tag-objects', cycle);
            this.addTag(name, cached.sha);
            return;
          }
          this.triedTags.add(name);
          let object = (
            await reader.get<{ object: { type: string; sha: string } }>(
              `${base}/git/ref/tags/${encodeURIComponent(name)}`,
              false,
              cycle,
            )
          ).data.object;
          const seen = new Set<string>();
          while (object.type === 'tag') {
            if (seen.has(object.sha) || seen.size >= 16)
              throw new Error('Annotated tag could not be resolved.');
            seen.add(object.sha);
            object = (
              await reader.get<{ object: { type: string; sha: string } }>(
                `${base}/git/tags/${object.sha}`,
                true,
                cycle,
              )
            ).data.object;
          }
          reader.controller.signal.throwIfAborted();
          if (object.type === 'commit') {
            this.addTag(name, object.sha);
            this.releaseRefs.set(name, {
              revision: this.catalogRevision,
              sha: object.sha,
            });
          }
        } catch (error) {
          if (error instanceof GitHubError && error.status === 404) return;
          if (reader === this.reader) this.triedTags.delete(name);
          throw error;
        }
      }),
    );
  }
  private fetchJobs(
    run: ActionRun,
    reader: GitHubReader,
    force: boolean,
    cycle?: DebugCycle,
  ) {
    const { id } = run,
      runAttempt = attempt(run),
      key = `${id}:${runAttempt}`,
      pending = this.jobRequests.get(key);
    if (pending) {
      debug.cache('actions-jobs', cycle, 'shared');
      return pending;
    }
    const old = this.jobs.get(run.id);
    if (!force && old?.attempt === attempt(run) && old.complete) {
      debug.cache('actions-jobs', cycle);
      return Promise.resolve();
    }
    const task = this.guard(`jobs:${run.id}`, reader, async () => {
      const resume =
        old?.attempt === attempt(run) && !old.complete && old.next > 1;
      const all = new Map((resume ? old.jobs : []).map((job) => [job.id, job]));
      let page = resume ? old.next : 1,
        total = 0,
        next = true;
      const retain = () => {
        const current = this.runs.get(id);
        return (
          !!current && activeRun(current) && attempt(current) === runAttempt
        );
      };
      for (let count = 0; count < 5 && next; count++) {
        const result = await reader.get<{
          total_count: number;
          jobs: ActionJob[];
        }>(
          `/repos/${this.state.repo}/actions/runs/${id}/attempts/${runAttempt}/jobs?per_page=100&page=${page}`,
          false,
          cycle,
          false,
          retain,
        );
        reader.controller.signal.throwIfAborted();
        const current = this.runs.get(run.id);
        if (!current || attempt(current) !== attempt(run)) return;
        if (!Array.isArray(result.data.jobs))
          throw new Error('Workflow job information is unavailable.');
        total = result.data.total_count;
        for (const job of result.data.jobs)
          if (
            job.run_id === run.id &&
            (job.run_attempt === undefined || job.run_attempt === attempt(run))
          )
            all.set(job.id, job);
        next = result.next;
        page++;
      }
      this.jobs.set(run.id, {
        attempt: attempt(run),
        jobs: [...all.values()],
        total,
        complete: !next && all.size === total,
        next: next ? page : 0,
      });
    }).finally(() => {
      if (this.jobRequests.get(key) === task) {
        this.jobRequests.delete(key);
        this.publish();
      }
    });
    this.jobRequests.set(key, task);
    this.publish();
    return task;
  }
  private async ensureJobs(force = false, cycle?: DebugCycle) {
    const reader = this.reader,
      targets = [
        ...new Set(
          [this.selected, ...this.visible.slice(0, 24)].filter(Boolean),
        ),
      ],
      tasks: Promise<void>[] = [];
    if (this.state.errors.actions) return;
    for (const sha of targets) {
      const runs = [...this.runs.values()].filter(
        (run) => run.head_sha === sha,
      );
      if (!runs.some(activeRun)) continue;
      // An active commit needs every workflow's denominator. Completed snapshots
      // are filled once and then reused while only active jobs keep polling.
      for (const run of runs)
        if (activeRun(run) || run.status === 'completed')
          tasks.push(
            this.fetchJobs(run, reader, activeRun(run) && force, cycle),
          );
    }
    await Promise.all(tasks);
  }
  watch = (shas: string[]) => {
    const next = [...new Set(shas)];
    if (
      next.length !== this.visible.length ||
      next.some((sha, i) => sha !== this.visible[i])
    ) {
      this.visible = next;
      if (this.trimActions()) this.publish();
      void this.ensureJobs();
    }
  };
  private select(sha: string) {
    if (sha === this.selected) return false;
    this.selected = sha;
    this.reader.pruneRetained();
    return true;
  }
  clearSelection = () => {
    if (this.select('')) this.publish();
  };
  inspect = (
    sha: string,
    force = false,
    withJobs = true,
    cycle?: DebugCycle,
  ) => {
    const changed = this.select(sha);
    const pending = this.lookups.get(sha);
    if (pending) {
      debug.cache('actions-runs', cycle, 'shared');
      if (changed) this.publish();
      return pending;
    }
    if (!force && this.checked.has(sha)) {
      debug.cache('actions-runs', cycle);
      if (changed) this.publish();
      return withJobs ? this.ensureJobs(false, cycle) : Promise.resolve();
    }
    const reader = this.reader,
      base = `/repos/${this.state.repo}`;
    const task = this.guard('actions', reader, async () => {
      if (force) {
        this.checked.delete(sha);
        this.lookupNext.delete(sha);
      }
      if (force || !this.lookupSeen.has(sha))
        this.lookupSeen.set(sha, new Set());
      const seen = this.lookupSeen.get(sha)!;
      let next = true,
        page = force ? 1 : this.lookupNext.get(sha) || 1;
      for (let count = 0; count < 3 && next; count++, page++) {
        // Forced refresh restarts at page one; deeper detail pages are cold.
        const retain = page <= 3 ? () => this.selected === sha : undefined;
        const result = await reader.get<{ workflow_runs: ActionRun[] }>(
          `${base}/actions/runs?head_sha=${encodeURIComponent(sha)}&per_page=100&page=${page}`,
          false,
          cycle,
          false,
          retain,
        );
        reader.controller.signal.throwIfAborted();
        if (!Array.isArray(result.data.workflow_runs))
          throw new Error('Actions history is unavailable.');
        const runs = result.data.workflow_runs.filter(
          (run) => run.head_sha === sha,
        );
        for (const run of runs) seen.add(run.id);
        this.upsert(runs);
        next = result.next;
        if (next) this.lookupNext.set(sha, page + 1);
      }
      if (!next) {
        this.lookupNext.delete(sha);
        this.lookupSeen.delete(sha);
        this.checked.add(sha);
        for (const [id, run] of this.runs)
          if (run.head_sha === sha && !seen.has(id)) this.removeRun(id);
      }
    })
      .then(async () => {
        if (
          withJobs &&
          reader === this.reader &&
          !reader.controller.signal.aborted
        )
          await this.ensureJobs(false, cycle);
      })
      .finally(() => {
        if (this.lookups.get(sha) === task) {
          this.lookups.delete(sha);
          reader.pruneRetained();
          this.publish();
        }
      });
    this.lookups.set(sha, task);
    this.publish();
    return task;
  };
  loadMore = (sha: string) => this.refresh(true, sha);
  // idle: the repository reported no push, so only unfinished Actions can have changed.
  // A catalog whose last read failed is still retried until it succeeds.
  refresh = (
    more = false,
    sha = this.selected,
    cycle?: DebugCycle,
    idle = false,
  ): Promise<RefreshResult> => {
    const changed = more && this.select(sha);
    if (this.batch) {
      debug.cache('other', cycle, 'shared');
      if (changed) this.publish();
      return this.batch;
    }
    if (!this.state.repo) return Promise.resolve({});
    const reader = this.reader;
    const task = Promise.resolve()
      .then(async () => {
        const quiet = idle && !more,
          skip = (kind: Kind) => quiet && !this.state.errors[kind];
        // Actions do not depend on tags; releases wait because they resolve against them.
        const actions = (
          skip('actions')
            ? [...this.runs.values()].some(activeRun)
            : !more || (!this.selected && this.next.actions)
        )
          ? this.guard('actions', reader, () =>
              this.page('actions', more ? this.next.actions : 1, reader, cycle),
            )
          : undefined;
        const deployments =
          (!quiet || this.state.errors.deployments) &&
          (!more || this.moreDeployments)
            ? this.guard('deployments', reader, () =>
                this.refreshDeployments(more, reader, cycle),
              )
            : undefined;
        if (!skip('tags') && (!more || this.next.tags))
          await this.guard('tags', reader, () =>
            this.versions('tags', more, reader, cycle),
          );
        if (reader !== this.reader) return {};
        await Promise.all([
          ...(!skip('releases') &&
          (!more || this.next.releases || this.needsReleaseResolution())
            ? [
                this.guard('releases', reader, async () => {
                  await this.versions('releases', more, reader, cycle);
                  await this.resolveReleases(reader, cycle);
                }),
              ]
            : []),
          ...(actions ? [actions] : []),
          ...(deployments ? [deployments] : []),
        ]);
        if (reader !== this.reader) return {};
        if (!more) await this.refreshActiveRuns(reader, cycle);
        if (reader !== this.reader) return {};
        if (
          this.selected &&
          (!this.checked.has(this.selected) ||
            (!more &&
              [...this.runs.values()].some(
                (run) => run.head_sha === this.selected && activeRun(run),
              )))
        )
          await this.inspect(this.selected, !more, false, cycle);
        if (reader !== this.reader) return {};
        await this.ensureJobs(!more, cycle);
        return {
          error: Object.values(this.state.errors).join(' · ') || undefined,
          retryAt: reader.retryAt || undefined,
        };
      })
      .finally(() => {
        if (cycle && reader.controller.signal.aborted) cycle.cancelled = true;
        if (this.batch === task) {
          this.batch = null;
          reader.pruneRetained();
          this.publish();
        }
      });
    this.batch = task;
    this.publish();
    return task;
  };
}
