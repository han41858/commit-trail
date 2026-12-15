import { pathToFileURL } from 'node:url';

export function preparePolicy(image, host) {
  if (!/^[a-z0-9][a-z0-9./:_-]*@sha256:[a-f0-9]{64}$/.test(image ?? ''))
    throw new Error(
      'A published, digest-pinned Commit Trail validation image is required.',
    );
  if (!/^commit-trail-[a-z0-9-]+-han41858\.vercel\.app$/.test(host ?? ''))
    throw new Error(
      'A verified, stable Vercel Preview host scoped to Commit Trail is required.',
    );

  const lockedDependencies =
    'cmp package.json /opt/commit-trail/package.json && cmp package-lock.json /opt/commit-trail/package-lock.json';
  return {
    version: 2,
    repository: 'han41858/commit-trail',
    base: 'main',
    preview: { environment: 'Preview', host },
    allow: ['src/', 'public/', 'assets/', 'docs/', 'index.html', 'README.md'],
    protect: [
      'docs/technical-guide.md',
      'docs/ai-development-cutover-settings.md',
      'docs/ai-development-preview-cutover.md',
      'docs/ai-development-v2-cutover.md',
    ],
    image,
    format: {
      name: 'format',
      command: `${lockedDependencies} && /opt/commit-trail/node_modules/.bin/prettier --write --ignore-unknown -- "$@"`,
      timeoutSeconds: 60,
    },
    checks: [
      {
        name: 'test-and-build',
        command: `${lockedDependencies} && ln -s /opt/commit-trail/node_modules node_modules && npm run format:check && npm test && node --test --test-isolation=none .github/scripts/*.test.mjs && npm run build`,
        timeoutSeconds: 180,
      },
    ],
    ci: { workflow: 'ci.yml', jobs: ['테스트 및 빌드'] },
    sequential: true,
    limits: {
      turns: 30,
      reviewTurns: 45,
      outputTokens: 32_000,
      inputBytes: 350_000,
      edits: 80,
      idleTimeout: 300_000,
      requestTimeout: 1_800_000,
      requests: 120,
      repairs: 4,
      stageRepairs: 2,
      refreshes: 2,
      attempts: 10,
      minutes: 80,
    },
  };
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const [, , image, host] = process.argv;
  console.log(JSON.stringify(preparePolicy(image, host), null, 2));
}
