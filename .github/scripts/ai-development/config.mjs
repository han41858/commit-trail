const formatCheck = './node_modules/.bin/prettier . --check';

export const config = {
  base: 'main',
  ciWorkflow: 'ci.yml',
  requiredJob: 'Test and build',
  maxReviews: 3,
  maxUnpublishedRestarts: 1,
  maxBaseRefreshes: 2,
  maxModelSessions: 26,
  // Provider call budget for one development or review request.
  limits: {
    turns: 30,
    reviewTurns: 45,
    outputTokens: 32_000,
    edits: 80,
    // Responses are streamed: the idle limit bounds the gap between events, the request limit the whole call.
    idleTimeout: 300_000,
    requestTimeout: 1_800_000,
    codexEffort: 'medium',
  },
  instructions: 'AGENTS.md',
  credentialsEnvironment: 'ai-development',
  docsOnlyChecks: [formatCheck],
  checks: [
    formatCheck,
    './node_modules/.bin/tsx --test "src/**/*.test.ts"',
    'node --test --test-isolation=none .github/scripts/*.test.mjs',
    './node_modules/.bin/tsc -b && ./node_modules/.bin/vite build',
  ],
};

export const agents = {
  codex: { name: 'Codex', email: 'noreply@openai.com' },
  claude: { name: 'Claude', email: 'noreply@anthropic.com' },
};

// Model names have no built-in default: a missing repository variable stops the run before a model call.
export const modelVariables = {
  codex: 'AI_CODEX_MODEL',
  claude: 'AI_CLAUDE_MODEL',
};

export function modelNames(env) {
  return Object.fromEntries(
    Object.entries(modelVariables).map(([agent, variable]) => [
      agent,
      env[variable],
    ]),
  );
}

export function automationBase(branch) {
  if (branch !== config.base)
    throw new Error('자동화 기본 브랜치는 main이어야 합니다.');
  return branch;
}
