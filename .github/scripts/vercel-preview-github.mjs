import { setTimeout as wait } from 'node:timers/promises';

const bot = 'github-actions[bot]';

// GitHub requests the Vercel preview check needs, bound to one repository.
export function createGitHub({
  repository,
  token,
  expectedDefaultBranch,
  request = fetch,
}) {
  const repo = `https://api.github.com/repos/${repository}`;
  const [owner, repoName] = repository.split('/');

  async function repositoryDefaultBranch() {
    const info = await api('');
    return info.default_branch;
  }

  async function assertDefaultBranch() {
    if ((await repositoryDefaultBranch()) !== expectedDefaultBranch)
      throw new Error(
        '저장소 기본 브랜치가 바뀌어 이 실행의 쓰기 작업을 중단했습니다.',
      );
  }

  async function api(path, { method = 'GET', payload } = {}) {
    if (method !== 'GET' && expectedDefaultBranch) await assertDefaultBranch();
    const url =
      path === '/graphql' ? 'https://api.github.com/graphql' : `${repo}${path}`;
    let response;
    for (let attempt = 0; attempt < (method === 'GET' ? 2 : 1); attempt++) {
      try {
        response = await request(url, {
          method,
          headers: {
            accept: 'application/vnd.github+json',
            authorization: `Bearer ${token}`,
            'content-type': 'application/json',
            'user-agent': 'commit-trail-vercel-preview',
            'x-github-api-version': '2022-11-28',
          },
          signal: AbortSignal.timeout(20_000),
          body: payload === undefined ? undefined : JSON.stringify(payload),
        });
      } catch {
        if (method !== 'GET' || attempt)
          throw new Error(
            `GitHub ${method} 요청의 응답을 확인할 수 없습니다. Actions 로그를 확인하세요.`,
          );
        continue;
      }
      if (method !== 'GET' || response.status < 500 || attempt) break;
      await response.body?.cancel();
      await wait(1000);
    }
    if (!response.ok)
      throw new Error(
        `GitHub ${method} 요청에 실패했습니다 (HTTP ${response.status}). Actions 설정과 토큰 권한을 확인하세요.`,
      );
    return response.status === 204 ? undefined : response.json();
  }

  async function findComment(number, predicate) {
    for (let page = 1; ; page++) {
      const comments = await api(
        `/issues/${number}/comments?per_page=100&page=${page}`,
      );
      const comment = comments.find(
        (item) => item.user?.login === bot && predicate(item.body),
      );
      if (comment || comments.length < 100) return comment;
    }
  }

  async function* graphPages(query, parameters, select) {
    let after = null;
    const seen = new Set();
    for (;;) {
      const response = await api('/graphql', {
        method: 'POST',
        payload: {
          query,
          variables: { owner, repo: repoName, ...parameters, after },
        },
      });
      if (response.errors?.length)
        throw new Error('GraphQL connection could not be verified');
      const connection = select(response.data?.repository);
      if (
        !Array.isArray(connection?.nodes) ||
        typeof connection.pageInfo?.hasNextPage !== 'boolean'
      )
        throw new Error('GraphQL connection could not be verified');
      yield connection.nodes;
      if (!connection.pageInfo.hasNextPage) return;
      after = connection.pageInfo.endCursor;
      if (typeof after !== 'string' || !after || seen.has(after))
        throw new Error('Invalid GraphQL cursor');
      seen.add(after);
    }
  }

  return {
    repositoryDefaultBranch,
    assertDefaultBranch,
    // True when an open Issue this PR closes asks for a preview and is not stopped.
    async previewRequested(pull) {
      for await (const nodes of graphPages(
        `query PreviewIssues($owner: String!, $repo: String!, $pull: Int!, $after: String) {
          repository(owner: $owner, name: $repo) {
            pullRequest(number: $pull) {
              closingIssuesReferences(first: 50, after: $after) {
                nodes { state repository { nameWithOwner } labels(first: 100) { nodes { name } pageInfo { hasNextPage } } }
                pageInfo { hasNextPage endCursor }
              }
            }
          }
        }`,
        { pull },
        (repo) => repo?.pullRequest?.closingIssuesReferences,
      )) {
        for (const issue of nodes) {
          if (
            issue.state !== 'OPEN' ||
            issue.repository?.nameWithOwner?.toLowerCase() !==
              repository.toLowerCase()
          )
            continue;
          if (!issue.labels || issue.labels.pageInfo?.hasNextPage)
            throw new Error('연결된 Issue의 라벨을 모두 확인할 수 없습니다.');
          const labels = issue.labels.nodes.map(({ name }) => name);
          if (labels.includes('preview') && !labels.includes('ai:stop'))
            return true;
        }
      }
      return false;
    },
    async previewDeployments(head) {
      const deployments = [];
      for (let page = 1; ; page++) {
        const entries = await api(
          `/deployments?sha=${encodeURIComponent(head)}&environment=Preview&per_page=100&page=${page}`,
        );
        deployments.push(...entries);
        if (entries.length < 100) return deployments;
      }
    },
    async latestDeploymentStatus(id) {
      const [status] = await api(`/deployments/${id}/statuses?per_page=1`);
      return status;
    },
    async previewCheck({ pull, head }) {
      for (let page = 1; ; page++) {
        const { check_runs: checks } = await api(
          `/commits/${head}/check-runs?check_name=Vercel+Preview&filter=all&per_page=100&page=${page}`,
        );
        const check = checks.find(
          (entry) =>
            entry.app?.slug === 'github-actions' &&
            entry.head_sha === head &&
            entry.external_id === `commit-trail-vercel-preview:${pull}:${head}`,
        );
        if (check || checks.length < 100) return check;
      }
    },
    setPreviewCheck(
      { pull, head },
      { id, deployment, url, conclusion, summary },
    ) {
      const payload = {
        name: 'Vercel Preview',
        external_id: `commit-trail-vercel-preview:${pull}:${head}`,
        status: conclusion ? 'completed' : 'in_progress',
        ...(conclusion ? { conclusion } : {}),
        ...(url ? { details_url: url } : {}),
        output: {
          title: 'Vercel Preview',
          summary,
          text: deployment ?? 'reserved',
        },
      };
      return id
        ? api(`/check-runs/${id}`, { method: 'PATCH', payload })
        : api('/check-runs', {
            method: 'POST',
            payload: { ...payload, head_sha: head },
          });
    },
    pull(number) {
      return api(`/pulls/${number}`);
    },
    async canStart(actor) {
      const { permission } = await api(
        `/collaborators/${encodeURIComponent(actor)}/permission`,
      );
      return ['admin', 'maintain', 'write'].includes(permission);
    },
    findPull(branch) {
      return api(
        `/pulls?state=all&head=${encodeURIComponent(`${owner}:${branch}`)}&per_page=100`,
      );
    },
    // The marker keeps one notice per key, including notices posted before this module existed.
    async notice(issue, message, key) {
      const marker = `<!-- commit-trail-ai-notice:${key} -->`;
      if (await findComment(issue, (body) => body.includes(marker))) return;
      await api(`/issues/${issue}/comments`, {
        method: 'POST',
        payload: { body: `${message}\n\n${marker}` },
      });
    },
    async ciRun(state, workflow) {
      const query = new URLSearchParams({
        branch: state.branch,
        head_sha: state.head,
        event: 'pull_request',
        per_page: '100',
      });
      const { workflow_runs: runs } = await api(
        `/actions/workflows/${encodeURIComponent(workflow)}/runs?${query}`,
      );
      return runs.find(
        (run) =>
          run.head_sha === state.head &&
          run.head_branch === state.branch &&
          run.head_repository?.full_name === repository &&
          (!run.pull_requests?.length ||
            run.pull_requests.some(({ number }) => number === state.pull)),
      );
    },
    async ciJobs(run) {
      const { jobs } = await api(
        `/actions/runs/${run.id}/attempts/${run.run_attempt}/jobs?per_page=100`,
      );
      return jobs;
    },
  };
}
