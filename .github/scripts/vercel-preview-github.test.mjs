import assert from 'node:assert/strict';
import test from 'node:test';
import { createGitHub } from './vercel-preview-github.mjs';

const repository = 'han41858/commit-trail';
const head = 'a'.repeat(40);

// Answers each request from the first route whose key is part of the URL.
function client(routes, options = {}) {
  const seen = [];
  const github = createGitHub({
    repository,
    token: 'workflow-token',
    ...options,
    request: async (url, init) => {
      seen.push({ url, method: init.method, body: init.body });
      const key = Object.keys(routes).find((part) => url.includes(part));
      const body = key
        ? routes[key](init)
        : { default_branch: options.defaultBranch ?? 'main' };
      return new Response(JSON.stringify(body), { status: 200 });
    },
  });
  return { github, seen };
}

test('selects only the pull_request CI run of the same branch, commit and PR', async () => {
  const run = {
    id: 3,
    head_sha: head,
    head_branch: 'feature/graph',
    head_repository: { full_name: repository },
    pull_requests: [{ number: 17 }],
  };
  const { github, seen } = client({
    '/actions/workflows/ci.yml/runs': () => ({
      workflow_runs: [
        { ...run, id: 1, head_repository: { full_name: 'fork/commit-trail' } },
        { ...run, id: 2, pull_requests: [{ number: 18 }] },
        run,
      ],
    }),
  });
  const found = await github.ciRun(
    { branch: 'feature/graph', head, pull: 17 },
    'ci.yml',
  );
  assert.equal(found.id, 3);
  assert.match(seen[0].url, /event=pull_request/);
  assert.match(seen[0].url, new RegExp(`head_sha=${head}`));
});

test('a preview request needs an open Issue of this repository with preview and without ai:stop', async () => {
  const issue = (labels, changes = {}) => ({
    state: 'OPEN',
    repository: { nameWithOwner: repository },
    labels: {
      nodes: labels.map((name) => ({ name })),
      pageInfo: { hasNextPage: false },
    },
    ...changes,
  });
  const requested = async (nodes) => {
    const { github } = client({
      '/graphql': () => ({
        data: {
          repository: {
            pullRequest: {
              closingIssuesReferences: {
                nodes,
                pageInfo: { hasNextPage: false },
              },
            },
          },
        },
      }),
    });
    return github.previewRequested(17);
  };
  assert.equal(await requested([issue(['preview'])]), true);
  assert.equal(await requested([issue(['preview', 'ai:stop'])]), false);
  assert.equal(
    await requested([issue(['preview'], { state: 'CLOSED' })]),
    false,
  );
  assert.equal(
    await requested([
      issue(['preview'], { repository: { nameWithOwner: 'other/repo' } }),
    ]),
    false,
  );
  await assert.rejects(
    requested([
      issue(['preview'], {
        labels: { nodes: [], pageInfo: { hasNextPage: true } },
      }),
    ]),
    /라벨을 모두 확인할 수 없습니다/,
  );
});

test('posts one notice per key and skips a key that is already posted', async () => {
  const comments = [];
  const { github, seen } = client({
    '/issues/17/comments': ({ method, body }) => {
      if (method === 'GET') return comments;
      comments.push({
        user: { login: 'github-actions[bot]' },
        body: JSON.parse(body).body,
      });
      return {};
    },
  });
  await github.notice(17, '프리뷰가 준비됐습니다.', `vercel-preview-${head}`);
  await github.notice(17, '프리뷰가 준비됐습니다.', `vercel-preview-${head}`);
  assert.equal(comments.length, 1);
  assert.match(comments[0].body, /commit-trail-ai-notice:vercel-preview-/);
  assert.equal(seen.filter(({ method }) => method === 'POST').length, 1);
});

test('refuses to write once the default branch differs from the expected one', async () => {
  const { github, seen } = client(
    {},
    { expectedDefaultBranch: 'main', defaultBranch: 'trunk' },
  );
  await assert.rejects(
    github.setPreviewCheck(
      { pull: 17, head },
      { conclusion: 'success', summary: 'ok' },
    ),
    /기본 브랜치가 바뀌어/,
  );
  assert.equal(
    seen.some(({ method }) => method !== 'GET'),
    false,
  );
});
