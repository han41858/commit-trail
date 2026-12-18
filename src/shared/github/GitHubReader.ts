import { debug, type DebugCycle } from '../debug/debug';
import { github, GitHubError, type GitHubPage } from './api';
import { RequestPool } from './RequestPool';
import { ResponseLru } from './ResponseLru';

// Per reader, bound opportunistically cached responses. Callers can separately
// retain validators and their 304 payloads while the paths are still polled.
export const GITHUB_RESPONSE_LIMIT = 24;

type RetainResponse = () => boolean;
type PendingResponse = {
  task: Promise<GitHubPage<unknown>>;
  retain?: RetainResponse;
};

// Each repository/token session owns its conditional cache and cancellation scope.
export class GitHubReader {
  private cache = new ResponseLru<GitHubPage<unknown>>(GITHUB_RESPONSE_LIMIT);
  private retained = new Map<
    string,
    { page: GitHubPage<unknown>; keep: RetainResponse }
  >();
  private pending = new Map<string, PendingResponse>();
  private pool = new RequestPool(4);
  readonly controller = new AbortController();
  retryAt = 0;
  constructor(private readonly token: string) {}
  cancel() {
    this.controller.abort();
    this.cache.clear();
    this.retained.clear();
    this.pending.clear();
  }
  pruneRetained() {
    for (const [path, { page, keep }] of this.retained) {
      if (keep()) continue;
      this.retained.delete(path);
      this.cache.set(path, page);
    }
  }
  get<T>(
    path: string,
    immutable = false,
    cycle?: DebugCycle,
    revalidate = false,
    retain?: RetainResponse,
  ): Promise<GitHubPage<T>> {
    cycle = cycle ?? debug.forSignal(this.controller.signal);
    const cached = (this.retained.get(path)?.page ?? this.cache.get(path)) as
      GitHubPage<T> | undefined;
    if (immutable && cached) {
      debug.cache(path, cycle);
      return Promise.resolve(cached);
    }
    const old = this.pending.get(path);
    if (old) {
      debug.cache(path, cycle, 'shared');
      old.retain ??= retain;
      return old.task as Promise<GitHubPage<T>>;
    }
    if (this.retryAt > Date.now())
      return Promise.reject(
        new GitHubError(
          'GitHub API rate limit reached. Waiting to retry.',
          429,
          this.retryAt,
          { key: 'github.rateLimitWaiting' },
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
        const keep = request.retain;
        if (result.etag && keep?.()) {
          this.cache.delete(path);
          this.retained.set(path, { page: result, keep });
        } else {
          this.retained.delete(path);
          this.cache.set(path, result);
        }
        return result;
      })
      .catch((error) => {
        if (error instanceof GitHubError && error.retryAt)
          this.retryAt = Math.max(this.retryAt, error.retryAt);
        throw error;
      })
      .finally(() => {
        if (this.pending.get(path) === request) this.pending.delete(path);
      });
    const request: PendingResponse = { task, retain };
    this.pending.set(path, request);
    return task;
  }
}
