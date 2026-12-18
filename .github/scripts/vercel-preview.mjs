import { appendFileSync, readFileSync } from 'node:fs';
import { setTimeout as wait } from 'node:timers/promises';
import { createGitHub } from './vercel-preview-github.mjs';

// The base branch and required CI come from the automation policy, the one place they are set.
const policy = JSON.parse(
  readFileSync(new URL('../ai-development.json', import.meta.url), 'utf8'),
);
const defaults = {
  base: policy.base,
  ciWorkflow: policy.ci.workflow,
  requiredJobs: policy.ci.jobs,
};
if (
  typeof defaults.base !== 'string' ||
  typeof defaults.ciWorkflow !== 'string' ||
  !Array.isArray(defaults.requiredJobs) ||
  !defaults.requiredJobs.length
)
  throw new Error('.github/ai-development.json의 base와 ci 설정을 확인하세요.');

const shaPattern = /^[a-f0-9]{40}$/;
const vercelBot = (user) =>
  user?.id === 35613825 && user.login === 'vercel[bot]' && user.type === 'Bot';
const previewUrl =
  /^https:\/\/commit-trail-[a-z0-9]+-han41858\.vercel\.app\/?$/;

export async function findGitPreview(github, head) {
  for (const deployment of await github.previewDeployments(head)) {
    if (
      !Number.isSafeInteger(deployment.id) ||
      deployment.id < 1 ||
      !vercelBot(deployment.creator) ||
      deployment.sha !== head ||
      deployment.environment !== 'Preview' ||
      deployment.production_environment !== false
    )
      continue;
    const status = await github.latestDeploymentStatus(deployment.id);
    if (status?.environment !== 'Preview' || !vercelBot(status.creator)) return;
    const url = previewUrl.test(status.environment_url || '')
      ? status.environment_url
      : undefined;
    if (status.state === 'success' && url)
      return { id: deployment.id, url, conclusion: 'success' };
    if (['failure', 'error'].includes(status.state))
      return { id: deployment.id, url, conclusion: 'failure' };
    // A newer preview still building must not reuse a previous success.
    return;
  }
}

async function requiredCIPassed(github, state) {
  const run = await github.ciRun(state, defaults.ciWorkflow);
  if (run?.status !== 'completed' || run.conclusion !== 'success') return false;
  const jobs = await github.ciJobs(run);
  return defaults.requiredJobs.every((required) =>
    jobs.some(
      ({ name, conclusion }) => name === required && conclusion === 'success',
    ),
  );
}

function workPull(pr, repository, base) {
  return (
    pr?.state === 'open' &&
    pr.base?.ref === base &&
    pr.base.repo?.full_name === repository &&
    pr.head?.repo?.full_name === repository &&
    pr.head.ref !== base &&
    shaPattern.test(pr.head.sha)
  );
}

async function previewRequest(github, pull) {
  if (await github.previewRequested(pull.number)) return 'issue';
  if (pull.labels?.some(({ name }) => name === 'preview')) return 'pull';
}

export async function identifyPreviewHead(github, pull, repository, base) {
  if (workPull(pull, repository, base) && (await previewRequest(github, pull)))
    return pull.head.sha;
}

export async function deployPreview({
  github,
  repository,
  pull,
  ciRun,
  base = defaults.base,
  sleep = () => wait(5000),
  attempts = 60,
}) {
  if (!workPull(pull, repository, base)) return;
  const state = {
    pull: pull.number,
    head: pull.head.sha,
    branch: pull.head.ref,
  };
  if (
    ciRun &&
    (state.head !== ciRun.head_sha ||
      state.branch !== ciRun.head_branch ||
      (ciRun.pull_requests?.length &&
        !ciRun.pull_requests.some(({ number }) => number === state.pull)))
  )
    return;

  async function requestKind() {
    const current = await github.pull(state.pull);
    if (
      !workPull(current, repository, base) ||
      current.head.sha !== state.head ||
      current.head.ref !== state.branch
    )
      return;
    return previewRequest(github, current);
  }

  if (!(await requestKind())) return;
  if (!(await requiredCIPassed(github, state))) return;
  const existing = await github.previewCheck(state);
  for (let attempt = 0; attempt < attempts; attempt++) {
    if (!(await requestKind())) return;
    const deployment = await findGitPreview(github, state.head);
    if (deployment) {
      const kind = await requestKind();
      if (!kind) return;
      await github.setPreviewCheck(state, {
        id: existing?.id,
        deployment: String(deployment.id),
        url: deployment.url,
        conclusion: deployment.conclusion,
        summary:
          deployment.conclusion === 'success'
            ? '현재 PR 커밋과 일치하는 Vercel Git 연동 프리뷰입니다.'
            : '현재 PR 커밋의 Vercel 빌드가 실패했습니다. Vercel에서 빌드를 확인하세요.',
      });
      if (deployment.conclusion === 'failure')
        throw new Error('현재 PR 커밋의 Vercel 빌드가 실패했습니다.');
      await github.notice(
        state.pull,
        `커밋 ${state.head}의 [Vercel 프리뷰](${deployment.url})가 준비됐습니다.${kind === 'issue' ? ' AI 자동 개발 상태 댓글에도 같은 HEAD의 프리뷰가 게시되면 확인 후 Issue의 preview 라벨을 제거해 주세요.' : ''}`,
        `vercel-preview-${state.head}`,
      );
      return;
    }
    if (attempt + 1 < attempts) await sleep();
  }
  if (!(await requestKind())) return;
  const summary =
    '현재 PR 커밋의 Vercel Git 연동 프리뷰를 확인하지 못했습니다. Vercel에서 빌드 상태를 확인한 뒤 다시 실행하세요.';
  await github.setPreviewCheck(state, {
    id: existing?.id,
    conclusion: 'action_required',
    summary,
  });
  throw new Error(summary);
}

async function main() {
  const env = process.env;
  const event = JSON.parse(readFileSync(env.GITHUB_EVENT_PATH, 'utf8'));
  const repository = env.GITHUB_REPOSITORY;
  if (event.repository?.full_name !== repository || !env.GH_TOKEN) return;
  const metadata = createGitHub({ repository, token: env.GH_TOKEN });
  const base =
    event.repository.default_branch ||
    (await metadata.repositoryDefaultBranch());
  if (base !== defaults.base)
    throw new Error(`자동화 기본 브랜치는 ${defaults.base}이어야 합니다.`);
  if (env.GITHUB_REF !== `refs/heads/${base}`) return;
  const github = createGitHub({
    repository,
    token: env.GH_TOKEN,
    expectedDefaultBranch: base,
  });
  await github.assertDefaultBranch();

  const run = event.workflow_run;
  let pull;
  if (env.GITHUB_EVENT_NAME === 'workflow_run') {
    if (
      run?.path !== `.github/workflows/${defaults.ciWorkflow}` ||
      run.event !== 'pull_request' ||
      run.status !== 'completed' ||
      run.conclusion !== 'success' ||
      run.head_repository?.full_name !== repository ||
      !run.head_branch ||
      !shaPattern.test(run.head_sha)
    )
      return;
    const pulls = (await github.findPull(run.head_branch)).filter(
      (pr) =>
        workPull(pr, repository, base) &&
        pr.head.sha === run.head_sha &&
        (!run.pull_requests?.length ||
          run.pull_requests.some(({ number }) => number === pr.number)),
    );
    if (pulls.length !== 1) return;
    [pull] = pulls;
  } else if (env.GITHUB_EVENT_NAME === 'workflow_dispatch') {
    const number = Number(event.inputs?.pull);
    if (
      !Number.isSafeInteger(number) ||
      number < 1 ||
      !event.sender?.login ||
      !(await github.canStart(event.sender.login))
    )
      return;
    pull = await github.pull(number);
  } else return;

  if (!workPull(pull, repository, base)) return;
  if (process.argv.includes('--identify')) {
    const head = await identifyPreviewHead(github, pull, repository, base);
    if (head) appendFileSync(env.GITHUB_OUTPUT, `head=${head}\n`);
    return;
  }
  if (pull.head.sha !== env.PREVIEW_HEAD) return;
  await deployPreview({ github, repository, pull, ciRun: run, base });
}

if (import.meta.main)
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
