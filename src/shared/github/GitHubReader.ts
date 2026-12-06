import { debug, type DebugCycle } from '../debug/debug';
import { github, GitHubError, type GitHubPage } from './api';
import { RequestPool } from './RequestPool';
import { ResponseLru } from './ResponseLru';

// Cover hot repository/ref/catalog pages and a working set of Actions lookups
// without keeping every 100-item page for each pane of a long-lived session.
export const GITHUB_RESPONSE_LIMIT = 24;

// Each repository/token session owns its conditional cache and cancellation scope.
export class GitHubReader {
  private cache = new ResponseLru<GitHubPage<unknown>>(GITHUB_RESPONSE_LIMIT);
  private pending = new Map<string, Promise<GitHubPage<unknown>>>();
  private pool = new RequestPool(4);
  readonly controller = new AbortController();
  retryAt = 0;
  constructor(private readonly token: string) {}
  cancel() {
    this.controller.abort();
    this.cache.clear();
    this.pending.clear();
  }
  get<T>(
    path: string,
    immutable = false,
    cycle?: DebugCycle,
    revalidate = false,
  ): Promise<GitHubPage<T>> {
    cycle = cycle ?? debug.forSignal(this.controller.signal);
    const cached = this.cache.get(path) as GitHubPage<T> | undefined;
    if (immutable && cached) {
      debug.cache(path, cycle);
      return Promise.resolve(cached);
    }
    const old = this.pending.get(path);
    if (old) {
      debug.cache(path, cycle, 'shared');
      return old as Promise<GitHubPage<T>>;
    }
    if (this.retryAt > Date.now())
      return Promise.reject(
        new GitHubError(
          'GitHub API rate limit reached. Waiting to retry.',
          429,
          this.retryAt,
        ),
      );
    const signal = this.controller.signal;
    const task = this.pool
      .run(
        signal,
        () => github<T>(path, this.token, signal, cached, cycle, revalidate),
        cycle,
      )
      .then((result) => {
        signal.throwIfAborted();
        this.cache.set(path, result);
        return result;
      })
      .catch((error) => {
        if (error instanceof GitHubError && error.retryAt)
          this.retryAt = Math.max(this.retryAt, error.retryAt);
        throw error;
      })
      .finally(() => {
        if (this.pending.get(path) === task) this.pending.delete(path);
      });
    this.pending.set(path, task);
    return task;
  }
}
