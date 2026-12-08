export function attemptUrl(repository, { runId, attempt }) {
  if (!Number.isSafeInteger(runId) || runId < 1) return null;
  const url = `https://github.com/${repository}/actions/runs/${runId}`;
  return Number.isSafeInteger(attempt) && attempt > 0
    ? `${url}/attempts/${attempt}`
    : url;
}

export function executionResult(state) {
  if (state.reasonCode === 'stopped') return '중단';
  if (state.reasonCode === 'waiting_dependency') return '선행 작업 대기';
  return (
    {
      awaiting_ci: 'CI 대기',
      awaiting_preview: '프리뷰 대기',
      recovering_base: '기준 브랜치 복구 대기',
      needs_human: '사람 확인 필요',
      failed: '실패',
      merged: '머지 및 Issue 종료 확인',
    }[state.status] ?? '단계 기록'
  );
}

export function jobResult(repository, { issue, state, stage, failed, run }) {
  const root = `https://github.com/${repository}`;
  const attempt = attemptUrl(repository, run);
  const result = failed
    ? '실패'
    : state
      ? executionResult(state)
      : stage
        ? 'Issue 상태 변경은 진행 댓글에서 확인'
        : '이 실행에서 Issue 결과를 기록하지 않음';
  return (
    [
      '## AI 개발 실행 결과',
      `**${result}**`,
      failed
        ? '실패 세부 정보는 실행 로그를 확인하세요. 아래 단계는 마지막으로 확인한 기록입니다.'
        : state?.reason,
      stage && `마지막 기록 단계 · \`${stage}\``,
      [
        issue && `[Issue #${issue}](${root}/issues/${issue})`,
        state?.pull && `[PR #${state.pull}](${root}/pull/${state.pull})`,
        attempt && `[Actions 실행 시도](${attempt})`,
      ]
        .filter(Boolean)
        .join(' · '),
    ]
      .filter(Boolean)
      .join('\n\n') + '\n\n'
  );
}
