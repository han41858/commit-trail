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
