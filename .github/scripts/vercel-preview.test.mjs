import assert from 'node:assert/strict';
import test from 'node:test';
import {
  deployPreview,
  findGitPreview,
  identifyPreviewHead,
} from './vercel-preview.mjs';

const repository = 'han41858/commit-trail';
const head = 'a'.repeat(40);
const otherHead = 'b'.repeat(40);
const repo = { full_name: repository };
const pull = {
  number: 17,
  state: 'open',
  base: { ref: 'main', repo },
  head: { ref: 'feature/graph', sha: head, repo },
};
const bot = { id: 35613825, login: 'vercel[bot]', type: 'Bot' };
const deployment = {
  id: 123,
  sha: head,
  environment: 'Preview',
  production_environment: false,
  creator: bot,
};
const url = 'https://commit-trail-abcdef-han41858.vercel.app';
const status = {
  state: 'success',
  environment: 'Preview',
  creator: bot,
  environment_url: url,
};

function fixture() {
  const data = {
    current: structuredClone(pull),
    requested: true,
    requiredJob: 'success',
    deployments: [deployment],
    status,
    writes: [],
    notices: new Map(),
  };
  const github = {
    pull: async () => data.current,
    previewRequested: async () => data.requested,
    ciRun: async () => ({ status: 'completed', conclusion: 'success' }),
    ciJobs: async () => [
      { name: '테스트 및 빌드', conclusion: data.requiredJob },
    ],
    previewDeployments: async (sha) => {
      assert.equal(sha, head);
      return data.deployments;
    },
    latestDeploymentStatus: async (id) => {
      assert.equal(id, deployment.id);
      return data.status;
    },
    previewCheck: async () => ({ id: 14 }),
    notice: async (_, body, key) => data.notices.set(key, body),
    setPreviewCheck: async (state, check) => data.writes.push({ state, check }),
  };
  return {
    data,
    github,
    run: (options) =>
      deployPreview({ github, repository, pull, attempts: 1, ...options }),
  };
}

test('publishes a successful check only for the labeled current PR after required CI', async () => {
  const { data, run } = fixture();
  data.requested = false;
  await run();
  data.requested = true;
  data.requiredJob = 'skipped';
  await run();
  data.requiredJob = 'success';
  await run({ ciRun: { head_sha: otherHead, head_branch: pull.head.ref } });
  assert.deepEqual(data.writes, []);

  await run();
  const [{ state, check }] = data.writes;
  assert.equal(state.head, head);
  assert.equal(check.id, 14);
  assert.equal(check.conclusion, 'success');
  assert.equal(check.deployment, '123');
  assert.equal(check.url, url);
  assert.equal(data.notices.size, 1);
});

test('matches Vercel-created Preview records and rejects foreign or stale proof', async () => {
  const { data, github } = fixture();
  for (const changes of [
    { sha: otherHead },
    { creator: { ...bot, id: 1 } },
    { environment: 'Production' },
    { production_environment: true },
  ]) {
    data.deployments = [{ ...deployment, ...changes }];
    assert.equal(await findGitPreview(github, head), undefined);
  }
  data.deployments = [deployment];
  for (const changes of [
    { state: 'pending' },
    { environment: 'Production' },
    { creator: { ...bot, type: 'User' } },
    { environment_url: 'https://commit-trail-abc-anotherteam.vercel.app' },
    {
      environment_url:
        'https://commit-trail-abcdef-han41858.vercel.app@evil.test',
    },
  ]) {
    data.status = { ...status, ...changes };
    assert.equal(await findGitPreview(github, head), undefined);
  }
  data.status = status;
  assert.deepEqual(await findGitPreview(github, head), {
    id: 123,
    url,
    conclusion: 'success',
  });
});

test('waits for Git Integration and never approves a PR that changed meanwhile', async () => {
  const { data, run } = fixture();
  data.deployments = [];
  await assert.rejects(run(), /프리뷰를 확인하지 못했습니다/);
  assert.equal(data.writes[0].check.conclusion, 'action_required');
  data.writes.length = 0;
  await run({
    attempts: 2,
    sleep: async () => {
      data.deployments = [deployment];
      data.current.head.sha = otherHead;
    },
  });
  assert.deepEqual(data.writes, []);
});

test('rechecks the current PR after reading a successful deployment', async () => {
  const { data, github, run } = fixture();
  github.latestDeploymentStatus = async () => {
    data.requested = false;
    return status;
  };
  await run();
  assert.deepEqual(data.writes, []);
});

test('records a trusted Vercel build failure immediately without waiting', async () => {
  for (const state of ['failure', 'error']) {
    const { data, run } = fixture();
    data.status = { ...status, state };
    await assert.rejects(
      run({
        attempts: 2,
        sleep: async () => assert.fail('polled a terminal build'),
      }),
      /빌드가 실패/,
    );
    assert.equal(data.writes[0].check.conclusion, 'failure');
    assert.equal(data.writes[0].check.url, url);
    assert.equal(data.notices.size, 0);
  }
});

test('pending and failed latest previews do not reuse an older success', async () => {
  const { data, github } = fixture();
  data.deployments = [{ ...deployment, id: 124 }, deployment];
  for (const state of [undefined, 'pending', 'error']) {
    github.latestDeploymentStatus = async (id) =>
      id === 124 ? state && { ...status, state } : status;
    const result = await findGitPreview(github, head);
    assert.equal(result?.conclusion, state === 'error' ? 'failure' : undefined);
  }
});

test('preview verification excludes PRs from main or targeting another branch', async () => {
  const { data, run } = fixture();
  data.current.head.ref = 'main';
  await run({ pull: data.current });
  data.current.head.ref = pull.head.ref;
  data.current.base.ref = 'maintenance';
  await run({ pull: data.current });
  assert.deepEqual(data.writes, []);
});

test('a pull-only preview label reports the current deployment without Issue approval instructions', async () => {
  const { data, github, run } = fixture();
  data.requested = false;
  assert.equal(
    await identifyPreviewHead(github, data.current, repository, 'main'),
    undefined,
  );
  data.current.labels = [{ name: 'preview' }];
  assert.equal(
    await identifyPreviewHead(github, data.current, repository, 'main'),
    head,
  );
  await run();
  assert.equal(data.writes[0].check.url, url);
  const [notice] = data.notices.values();
  assert.match(notice, /Vercel 프리뷰/);
  assert.doesNotMatch(notice, /preview_approved_head/);
});
