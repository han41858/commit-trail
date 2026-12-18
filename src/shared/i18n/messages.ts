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
