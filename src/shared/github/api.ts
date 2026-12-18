import type { Branch, Commit } from '../model';
import type { ClosedPull } from '../../repository/recommendations';
import { debug, type DebugCycle } from '../debug/debug';
import { formatMessage, type Message } from '../i18n/messages';
import { requestActivity } from './requestActivity';
export type BranchActivity = {
  ref: string;
  timestamp: string;
  activity_type: string;
};
export class GitHubError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly retryAt?: number,
    readonly detail?: Message,
  ) {
    super(message);
  }
}
export class GitHubConnectionError extends Error {
  readonly detail = { key: 'github.connection' } as const;

  constructor() {
    super(formatMessage('en', { key: 'github.connection' }));
  }
}

export function githubErrorDetail(error: unknown): Message | undefined {
  return error instanceof GitHubError || error instanceof GitHubConnectionError
    ? error.detail
    : undefined;
}

function responseError(status: number, detail: Message, retryAt?: number) {
  return new GitHubError(formatMessage('en', detail), status, retryAt, detail);
}
export type GitHubPage<T> = {
  data: T;
  next: boolean;
  lastPage?: number;
  nextCursor?: string;
  etag?: string;
  oauthScopes?: string[];
};
export async function github<T>(
  path: string,
  token: string,
  signal?: AbortSignal,
  cached?: GitHubPage<T>,
  cycle?: DebugCycle,
  // Ref state must not come from the browser's HTTP cache: GitHub allows reuse
  // for 60 seconds, so a deleted branch could be read back as live.
  revalidate = false,
): Promise<GitHubPage<T>> {
  const probe = debug.request(
    path,
    !!cached?.etag,
    cycle ?? debug.forSignal(signal),
    signal?.aborted,
  );
  const repository = path.match(/^\/repos\/([^/?]+\/[^/?]+)(?:[/?]|$)/)?.[1];
  const finish = requestActivity.begin(signal, repository);
  try {
    let r: Response;
    try {
      r = await fetch(`https://api.github.com${path}`, {
        signal,
        // A request carrying If-None-Match already bypasses the browser cache.
        ...(revalidate && !cached?.etag ? { cache: 'no-cache' as const } : {}),
        headers: {
          Accept: 'application/vnd.github+json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...(cached?.etag ? { 'If-None-Match': cached.etag } : {}),
        },
      });
    } catch (e) {
      if (signal?.aborted) throw e;
      throw new GitHubConnectionError();
    }
    probe?.response(r);
    if (r.status === 304 && cached) return cached;
    if (!r.ok) {
      if (r.status === 403 || r.status === 429) {
        const remaining = r.headers.get('X-RateLimit-Remaining'),
          retry = r.headers.get('Retry-After');
        let rateMessage = false;
        try {
          const body = await r.json();
          rateMessage =
            typeof body?.message === 'string' &&
            /rate limit|abuse detection/i.test(body.message);
        } catch {
          /* Error bodies are never shown to users. */
        }
        if (
          r.status === 429 ||
          remaining === '0' ||
          retry !== null ||
          rateMessage
        ) {
          const reset = Number(r.headers.get('X-RateLimit-Reset')) * 1000;
          const retryTime =
            retry !== null
              ? /^\d+$/.test(retry)
                ? Date.now() + Number(retry) * 1000
                : Date.parse(retry)
              : NaN;
          const retryAt = Number.isFinite(retryTime)
            ? retryTime
            : remaining === '0' && reset > Date.now()
              ? reset
              : Date.now() + 60000;
          throw responseError(
            r.status,
            {
              key: token ? 'github.rateLimit' : 'github.anonymousRateLimit',
              params: { retryAt },
            },
            retryAt,
          );
        }
        throw responseError(r.status, { key: 'github.denied' });
      }
      throw responseError(
        r.status,
        r.status === 401
          ? { key: 'github.invalidToken' }
          : r.status === 404
            ? { key: 'github.repositoryNotFound' }
            : r.status === 409
              ? { key: 'github.emptyRepository' }
              : { key: 'github.requestFailed', params: { status: r.status } },
      );
    }
    const link = r.headers.get('Link') || '';
    const last = link.match(/<([^>]+)>;\s*rel="last"/);
    const page = last
      ? Number(
          new URL(last[1], 'https://api.github.com').searchParams.get('page'),
        )
      : NaN;
    const next = link.match(/<([^>]+)>;\s*rel="next"/);
    const cursor = next
      ? new URL(next[1], 'https://api.github.com').searchParams.get('after')
      : null;
    return {
      data: await r.json(),
      next: /rel="next"/.test(link),
      ...(Number.isSafeInteger(page) && page > 0 ? { lastPage: page } : {}),
      ...(cursor ? { nextCursor: cursor } : {}),
      ...(r.headers.get('ETag') ? { etag: r.headers.get('ETag')! } : {}),
      ...(r.headers.has('X-OAuth-Scopes')
        ? {
            oauthScopes: r.headers
              .get('X-OAuth-Scopes')!
              .split(',')
              .map((scope) => scope.trim())
              .filter(Boolean),
          }
        : {}),
    };
  } catch (error) {
    probe?.finish(
      signal?.aborted ||
        (error instanceof DOMException && error.name === 'AbortError')
        ? 'cancelled'
        : 'failed',
    );
    throw error;
  } finally {
    probe?.finish('success');
    finish();
  }
}
export const commitsPage = (
  repo: string,
  branch: string,
  page: number,
  token: string,
  signal?: AbortSignal,
  since?: number,
) =>
  github<Commit[]>(
    `/repos/${repo}/commits?sha=${encodeURIComponent(branch)}&per_page=100&page=${page}${since === undefined ? '' : `&since=${encodeURIComponent(new Date(since).toISOString())}`}`,
    token,
    signal,
  );
export const branchesPage = (
  repo: string,
  page: number,
  token: string,
  signal?: AbortSignal,
) =>
  github<Branch[]>(
    `/repos/${repo}/branches?per_page=100&page=${page}`,
    token,
    signal,
    undefined,
    undefined,
    true,
  );

export async function branchByName(
  repo: string,
  name: string,
  token: string,
  signal?: AbortSignal,
) {
  try {
    return (
      await github<Branch>(
        `/repos/${repo}/branches/${encodeURIComponent(name)}`,
        token,
        signal,
        undefined,
        undefined,
        true,
      )
    ).data;
  } catch (e) {
    if (e instanceof GitHubError && e.status === 404) return null;
    throw e;
  }
}
export const closedPullsPage = (
  repo: string,
  page: number,
  token: string,
  signal?: AbortSignal,
) =>
  github<ClosedPull[]>(
    `/repos/${repo}/pulls?state=closed&sort=updated&direction=desc&per_page=100&page=${page}`,
    token,
    signal,
  );

export const branchActivityPage = (
  repo: string,
  after: string | undefined,
  token: string,
  signal?: AbortSignal,
) =>
  github<BranchActivity[]>(
    `/repos/${repo}/activity?time_period=year&direction=desc&per_page=100${after === undefined ? '' : `&after=${encodeURIComponent(after)}`}`,
    token,
    signal,
  );
