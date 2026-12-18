import type { Language } from './language';

const en = {
  'options.label': 'View options',
  'options.language': 'Language',
  'options.systemLanguage': 'System language',
  'options.theme': 'Theme',
  'options.colorTheme': 'Color theme',
  'options.systemTheme': 'System',
  'options.dark': 'Dark',
  'options.light': 'Light',
  'options.autoRefresh': 'Auto refresh',
  'options.interval': 'Interval',
  'options.refreshInterval': 'Refresh interval',
  'options.interval30': '30 seconds',
  'options.interval60': '1 minute',
  'options.interval300': '5 minutes',
  'options.development': 'Development',
  'options.builtAt': 'Built at {dateTime}',
  'app.home': 'Commit Trail home',
  'app.settings': 'Options',
  'app.splitView': 'Split view',
  'app.accessToken': 'Access token',
  'app.accessTokenApplied': 'Access token applied',
  'app.token': 'Token',
  'app.oldestFirst': 'Oldest first; newer commits below',
  'app.newestFirst': 'Newest first; older commits below',
  'app.newerBelow': '↓ Newer',
  'app.olderBelow': '↓ Older',
  'app.monitor': 'Repository monitor',
  'app.repository': 'Repository {repository}',
  'app.commitGraph': 'Commit graph for {repository}',
  'app.repositoryUnavailable': 'Repository unavailable',
  'app.noCommits': 'No commits',
  'app.tagline': 'Follow your commit trail.',
  'app.intro': 'Choose a repository. Explore its branches as they evolve.',
  'app.explore': 'Explore',
  'app.exploreRepository': 'Explore {repository}',
  'app.repositoryError': 'Repository error: {detail}',
  'status.oneCommit': '{count} commit',
  'status.commits': '{count} commits',
  'status.retryDiscovery': 'Retry recent branch discovery',
  'status.retryBranches': 'Retry branches',
  'status.rateLimitToken': 'Rate limit · token needed',
  'status.updated': 'Updated {time}',
  'status.metadataUnavailable': 'Metadata unavailable',
  'refresh.repository': 'Refresh repository',
  'refresh.repositories': 'Refresh repositories',
  'refresh.running': 'Refreshing repositories',
  'refresh.paused': 'Refresh repositories (auto refresh paused)',
  'refresh.retry': 'Retry',
  'refresh.retrySeconds': 'Retry in {count}s',
  'refresh.retryMinutes': 'Retry in {count}m',
  'refresh.failed': 'Refresh failed',
  'refresh.failureDetail': 'Refresh failed: {detail}',
  'monitor.controls': 'Repository monitor controls',
  'monitor.exit': 'Return to single view',
  'monitor.manage': 'Manage repositories',
  'monitor.hideControls': 'Hide monitor controls',
  'monitor.showControls': 'Show monitor controls',
  'monitor.loadingRepository': 'Loading repository',
  'monitor.rateLimitToken': 'GitHub rate limit · token needed',
  'monitor.rateLimitWaiting': 'GitHub rate limit · waiting to retry',
  'monitor.refreshRateLimited':
    'Refresh failed: GitHub API rate limit reached. Waiting to retry.',
  'monitor.updateFailed': 'Repository update failed.',
  'monitor.discoveryFailed': 'Branch discovery failed: {detail}',
  'monitor.metadataFailed': 'Metadata unavailable: {detail}',
  'monitor.closeSetup': 'Close monitor setup',
  'monitor.setupIntro':
    'Watch up to {count} repositories side by side. Landscape works best.',
  'monitor.selectedRepositories': 'Selected repositories',
  'monitor.reorder': 'Reorder {repository}',
  'monitor.dragToReorder': 'Drag to reorder',
  'monitor.columnReorderHelp':
    'Drag to reorder. Keyboard ordering is available in Split view setup.',
  'monitor.setupReorderHelp': 'Drag or use Up/Down to reorder',
  'monitor.position': 'Position {position} of {total}',
  'monitor.moving': 'Moving {repository}. Position {position} of {total}.',
  'monitor.moved': '{repository} moved to position {position} of {total}.',
  'monitor.keptPosition': '{repository} kept position {position} of {total}.',
  'monitor.reorderCancelled': 'Reordering {repository} cancelled.',
  'monitor.showFullName': 'Show full repository name: {repository}',
  'monitor.repositoryName': 'Repository name',
  'monitor.close': 'Close',
  'monitor.removeRepository': 'Remove {repository} from monitor',
  'monitor.invalidRepository': 'Enter a GitHub URL or owner/repo.',
  'monitor.alreadySelected': 'Repository already selected.',
  'monitor.selectionLimit': 'Select up to {count} repositories.',
  'monitor.repositoryInput': 'Repository to monitor',
  'monitor.repositoryPlaceholder': 'owner or owner/repo',
  'monitor.add': 'Add',
  'monitor.recentRepositories': 'Recent repositories',
  'monitor.addRepository': 'Add {repository} to monitor',
  'monitor.shareNote':
    'Shared links include repository and branch names, including private ones. Share with care.',
  'monitor.copyLink': 'Copy link',
  'monitor.copied': 'Copied!',
  'monitor.copyFailed': 'Copy failed',
  'monitor.linkCopied': 'Link copied.',
  'monitor.linkCopyFailed': 'Could not copy link.',
  'monitor.selectionCount': '{count} / {total}',
  'monitor.apply': 'Apply changes',
  'monitor.start': 'Start split view',
  'ui.loading': 'Loading…',
  'ui.loadingHistory': 'Loading history',
  'ui.oneActiveRequest': '{label}, {count} active request',
  'ui.activeRequests': '{label}, {count} active requests',
  'ui.requestCount': 'x{count}',
  'pwa.update': 'App update',
  'pwa.ready': 'A new version of Commit Trail is ready.',
  'pwa.applying': 'Updating…',
  'pwa.apply': 'Update app',
  'pwa.dismiss': 'Dismiss app update',
  'pwa.later': 'Later',
  'pwa.failed': 'Could not apply the update. Please try again.',
} as const;

type MessageKey = keyof typeof en;

const ko = {
  'options.label': '보기 설정',
  'options.language': '언어',
  'options.systemLanguage': '시스템 언어',
  'options.theme': '테마',
  'options.colorTheme': '색상 테마',
  'options.systemTheme': '시스템 설정',
  'options.dark': '어둡게',
  'options.light': '밝게',
  'options.autoRefresh': '자동 갱신',
  'options.interval': '갱신 주기',
  'options.refreshInterval': '갱신 주기',
  'options.interval30': '30초',
  'options.interval60': '1분',
  'options.interval300': '5분',
  'options.development': '개발 모드',
  'options.builtAt': '빌드 시각: {dateTime}',
  'app.home': 'Commit Trail 홈',
  'app.settings': '설정',
  'app.splitView': '분할 보기',
  'app.accessToken': '액세스 토큰',
  'app.accessTokenApplied': '액세스 토큰 적용됨',
  'app.token': '토큰',
  'app.oldestFirst': '오래된 커밋부터 표시, 아래로 갈수록 최신',
  'app.newestFirst': '최신 커밋부터 표시, 아래로 갈수록 오래됨',
  'app.newerBelow': '↓ 최신으로',
  'app.olderBelow': '↓ 과거로',
  'app.monitor': '저장소 모니터',
  'app.repository': '{repository} 저장소',
  'app.commitGraph': '{repository} 커밋 그래프',
  'app.repositoryUnavailable': '저장소를 불러올 수 없습니다',
  'app.noCommits': '커밋 없음',
  'app.tagline': '커밋의 흔적을 따라가세요.',
  'app.intro': '저장소를 선택하고 브랜치가 어떻게 변해 왔는지 살펴보세요.',
  'app.explore': '예제 열기',
  'app.exploreRepository': '{repository} 예제 열기',
  'app.repositoryError': '저장소 오류: {detail}',
  'status.oneCommit': '커밋 {count}개',
  'status.commits': '커밋 {count}개',
  'status.retryDiscovery': '최근 브랜치 탐색 다시 시도',
  'status.retryBranches': '브랜치 탐색 다시 시도',
  'status.rateLimitToken': '요청 한도 도달 · 토큰 필요',
  'status.updated': '{time} 갱신 완료',
  'status.metadataUnavailable': '메타데이터를 불러올 수 없음',
  'refresh.repository': '저장소 갱신',
  'refresh.repositories': '저장소 모두 갱신',
  'refresh.running': '저장소 갱신 중…',
  'refresh.paused': '저장소 모두 갱신 (자동 갱신 일시 중지)',
  'refresh.retry': '다시 시도',
  'refresh.retrySeconds': '{count}초 후 다시 시도',
  'refresh.retryMinutes': '{count}분 후 다시 시도',
  'refresh.failed': '갱신 실패',
  'refresh.failureDetail': '갱신 실패: {detail}',
  'monitor.controls': '분할 보기 조작 메뉴',
  'monitor.exit': '단일 보기로 돌아가기',
  'monitor.manage': '저장소 관리',
  'monitor.hideControls': '분할 보기 메뉴 접기',
  'monitor.showControls': '분할 보기 메뉴 펼치기',
  'monitor.loadingRepository': '저장소를 불러오는 중…',
  'monitor.rateLimitToken': 'GitHub 요청 한도 도달 · 토큰 필요',
  'monitor.rateLimitWaiting': 'GitHub 요청 한도 도달 · 재시도 대기 중',
  'monitor.refreshRateLimited':
    '갱신 실패: GitHub API 요청 한도에 도달했습니다. 재시도 대기 중입니다.',
  'monitor.updateFailed': '저장소를 갱신하지 못했습니다.',
  'monitor.discoveryFailed': '브랜치 탐색 실패: {detail}',
  'monitor.metadataFailed': '메타데이터를 불러올 수 없음: {detail}',
  'monitor.closeSetup': '분할 보기 설정 닫기',
  'monitor.setupIntro':
    '저장소를 최대 {count}개까지 나란히 볼 수 있습니다. 가로 화면을 권장합니다.',
  'monitor.selectedRepositories': '선택한 저장소',
  'monitor.reorder': '{repository} 순서 변경',
  'monitor.dragToReorder': '드래그하여 순서 변경',
  'monitor.columnReorderHelp':
    '드래그하여 순서를 변경하세요. 키보드로는 분할 보기 설정에서 순서를 변경할 수 있습니다.',
  'monitor.setupReorderHelp': '드래그하거나 위·아래 방향키로 순서 변경',
  'monitor.position': '전체 {total}개 중 {position}번째',
  'monitor.moving': '{repository} 이동 중. 전체 {total}개 중 {position}번째.',
  'monitor.moved': '{repository} 이동 완료. 전체 {total}개 중 {position}번째.',
  'monitor.keptPosition':
    '{repository} 위치 유지. 전체 {total}개 중 {position}번째.',
  'monitor.reorderCancelled': '{repository} 순서 변경을 취소했습니다.',
  'monitor.showFullName': '전체 저장소 이름 보기: {repository}',
  'monitor.repositoryName': '저장소 이름',
  'monitor.close': '닫기',
  'monitor.removeRepository': '분할 보기에서 {repository} 제거',
  'monitor.invalidRepository': 'GitHub URL 또는 owner/repo를 입력하세요.',
  'monitor.alreadySelected': '이미 선택한 저장소입니다.',
  'monitor.selectionLimit': '저장소는 최대 {count}개까지 선택할 수 있습니다.',
  'monitor.repositoryInput': '분할 보기에 추가할 저장소',
  'monitor.repositoryPlaceholder': '소유자 또는 owner/repo',
  'monitor.add': '추가',
  'monitor.recentRepositories': '최근 저장소',
  'monitor.addRepository': '분할 보기에 {repository} 추가',
  'monitor.shareNote':
    '공유 링크에는 비공개 저장소와 브랜치 이름도 포함됩니다. 공유할 때 주의하세요.',
  'monitor.copyLink': '링크 복사',
  'monitor.copied': '복사 완료',
  'monitor.copyFailed': '복사 실패',
  'monitor.linkCopied': '링크를 복사했습니다.',
  'monitor.linkCopyFailed': '링크를 복사하지 못했습니다.',
  'monitor.selectionCount': '{count} / {total}',
  'monitor.apply': '변경 적용',
  'monitor.start': '분할 보기 시작',
  'ui.loading': '불러오는 중…',
  'ui.loadingHistory': '커밋 이력을 불러오는 중',
  'ui.oneActiveRequest': '{label}, 진행 중인 요청 {count}개',
  'ui.activeRequests': '{label}, 진행 중인 요청 {count}개',
  'ui.requestCount': 'x{count}',
  'pwa.update': '앱 업데이트',
  'pwa.ready': 'Commit Trail 새 버전을 사용할 수 있습니다.',
  'pwa.applying': '업데이트 중…',
  'pwa.apply': '앱 업데이트',
  'pwa.dismiss': '앱 업데이트 안내 닫기',
  'pwa.later': '나중에',
  'pwa.failed': '업데이트를 적용하지 못했습니다. 다시 시도해 주세요.',
} as const satisfies Record<MessageKey, string>;

export const resources = { en, ko } as const satisfies Record<
  Language,
  Record<MessageKey, string>
>;

type Placeholders<Text extends string> =
  Text extends `${string}{${infer Name}}${infer Rest}`
    ? Name | Placeholders<Rest>
    : never;

type ParamName<Key extends MessageKey> = Placeholders<(typeof en)[Key]>;
type Params<Key extends MessageKey> = Record<ParamName<Key>, string | number>;

export type TranslationArgs = {
  [Key in MessageKey]: [ParamName<Key>] extends [never]
    ? [key: Key, params?: never]
    : [key: Key, params: Params<Key>];
}[MessageKey];

// Store the descriptor rather than a string so it follows later UI language changes.
export type Message = {
  [Key in MessageKey]: [ParamName<Key>] extends [never]
    ? { key: Key; params?: never }
    : { key: Key; params: Params<Key> };
}[MessageKey];

function interpolate(
  template: string,
  params?: Readonly<Record<string, string | number>>,
) {
  return template.replace(/\{(\w+)\}/g, (placeholder, name: string) =>
    String(params?.[name] ?? placeholder),
  );
}

export function translate(
  language: Language,
  ...[key, params]: TranslationArgs
) {
  return interpolate(resources[language][key], params);
}

export function formatMessage(language: Language, message: Message) {
  return interpolate(resources[language][message.key], message.params);
}
