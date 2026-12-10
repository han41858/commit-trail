// Builds the `common` object of the shared state record format. The internal
// state keeps its own field names and values; this only adds a translated view
// for external observers.
const positive = (value) => Number.isSafeInteger(value) && value > 0;
const commit = (value) =>
  typeof value === 'string' && /^[a-f0-9]{40}$/.test(value);
const code = (value) => typeof value === 'string' && /^[a-z_]+$/.test(value);
const agentNames = ['codex', 'claude'];

const inProgress = {
  queued: { status: 'queued' },
  developing: { status: 'developing', phase: 'development' },
  revising: { status: 'developing', phase: 'revision' },
  reviewing: { status: 'reviewing', phase: 'review' },
  merging: { status: 'waiting_merge', phase: 'merge' },
  awaiting_ci: { status: 'waiting_ci', phase: 'ci' },
  recovering_base: { status: 'recovering_base', phase: 'base_refresh' },
  merged: { status: 'completed' },
};

function translate(state) {
  if (inProgress[state.status]) return inProgress[state.status];
  if (state.status === 'awaiting_preview')
    return { status: 'needs_human', reasonCode: 'awaiting_preview' };
  if (state.status === 'failed')
    return {
      status: 'failed',
      reasonCode: code(state.reasonCode)
        ? state.reasonCode
        : 'automation_error',
    };
  if (state.status !== 'needs_human') return null;
  // The PR is merged and only the Issue close is unconfirmed.
  if (commit(state.mergeCommit))
    return { status: 'merged', phase: 'completion' };
  if (state.waitingForDependencies || state.reasonCode === 'waiting_dependency')
    return { status: 'waiting_dependency' };
  if (state.awaitingCI) {
    const reasonCode = code(state.ciStatus)
      ? state.ciStatus
      : 'action_required';
    return {
      status: state.ciFailed ? 'ci_failed' : 'needs_human',
      phase: 'ci',
      reasonCode,
    };
  }
  if (state.reasonCode === 'stopped')
    return { status: 'stopped', reasonCode: 'stopped' };
  return {
    status: 'needs_human',
    reasonCode: code(state.reasonCode) ? state.reasonCode : 'action_required',
  };
}

// Returns null when the writing run or another required field is unavailable or the internal status has
// no documented counterpart: the record is then written without `common`.
// `writer` is the Actions run that writes this record. It can differ from the
// run kept in the internal state, which the engine uses to find its own run.
export function commonState(state, updatedAt, writer) {
  const translated = state && translate(state);
  if (
    !translated ||
    !positive(state.issue) ||
    !positive(writer?.runId) ||
    !positive(writer.attempt) ||
    !(updatedAt instanceof Date) ||
    !Number.isFinite(updatedAt.getTime())
  )
    return null;
  const common = {
    version: 1,
    issue: state.issue,
    status: translated.status,
    runId: writer.runId,
    attempt: writer.attempt,
    updatedAt: updatedAt.toISOString().replace(/\.\d{3}Z$/, 'Z'),
  };
  if (positive(state.pull)) common.pullNumber = state.pull;
  if (commit(state.base)) common.base = state.base;
  if (commit(state.head) && state.head !== state.base) common.head = state.head;
  if (translated.phase) common.phase = translated.phase;
  if (agentNames.includes(state.developer)) {
    common.developer = state.developer;
    common.reviewer = agentNames.find((name) => name !== state.developer);
  }
  if (translated.reasonCode) {
    common.reasonCode = translated.reasonCode;
    if (typeof state.reason === 'string' && state.reason)
      common.reason = state.reason;
    common.resumable = translated.reasonCode !== 'model_budget_exhausted';
  }
  return common;
}
