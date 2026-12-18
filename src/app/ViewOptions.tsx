import type { RefObject } from 'react';
import { formatDateTime } from '../shared/i18n/format';
import { useI18n } from '../shared/i18n/I18nProvider';
import {
  isLanguageChoice,
  languageNames,
  type LanguageChoice,
} from '../shared/i18n/language';

const BUILD_TIME = import.meta.env.DEV ? null : __BUILD_TIME__;

export function LanguageSelect({
  choice,
  onChange,
}: {
  choice: LanguageChoice;
  onChange: (choice: LanguageChoice) => void;
}) {
  const { t } = useI18n();
  return (
    <label data-language-control="">
      {t('options.language')}
      <select
        aria-label={t('options.language')}
        value={choice}
        onChange={(event) => {
          const value = event.target.value;
          if (isLanguageChoice(value)) onChange(value);
        }}
      >
        <option value="system">{t('options.systemLanguage')}</option>
        {Object.entries(languageNames).map(([code, name]) => (
          <option key={code} value={code} lang={code}>
            {name}
          </option>
        ))}
      </select>
    </label>
  );
}

export function ViewOptions({
  panelRef,
  theme,
  languageChoice,
  autoRefresh,
  seconds,
  hasToken,
  onLanguageChange,
  onThemeChange,
  onAutoRefreshChange,
  onIntervalChange,
}: {
  panelRef: RefObject<HTMLElement | null>;
  theme: string;
  languageChoice: LanguageChoice;
  autoRefresh: boolean;
  seconds: number;
  hasToken: boolean;
  onLanguageChange: (choice: LanguageChoice) => void;
  onThemeChange: (theme: string) => void;
  onAutoRefreshChange: (enabled: boolean) => void;
  onIntervalChange: (seconds: number) => void;
}) {
  const { language, t } = useI18n();
  const buildLabel = BUILD_TIME
    ? t('options.builtAt', {
        dateTime: formatDateTime(language, new Date(BUILD_TIME), {
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
          hourCycle: 'h23',
        }),
      })
    : t('options.development');
  return (
    <section
      ref={panelRef}
      className="options-menu floating-panel"
      id="options-menu"
      aria-label={t('options.label')}
    >
      <LanguageSelect choice={languageChoice} onChange={onLanguageChange} />
      <label>
        {t('options.theme')}
        <select
          aria-label={t('options.colorTheme')}
          value={theme}
          onChange={(e) => onThemeChange(e.target.value)}
        >
          <option value="system">{t('options.systemTheme')}</option>
          <option value="dark">{t('options.dark')}</option>
          <option value="light">{t('options.light')}</option>
        </select>
      </label>
      <label>
        {t('options.autoRefresh')}
        <input
          type="checkbox"
          aria-label={t('options.autoRefresh')}
          checked={autoRefresh}
          onChange={(e) => onAutoRefreshChange(e.target.checked)}
        />
      </label>
      <label>
        {t('options.interval')}
        <select
          aria-label={t('options.refreshInterval')}
          value={seconds}
          onChange={(e) => onIntervalChange(Number(e.target.value))}
        >
          {hasToken && <option value={30}>{t('options.interval30')}</option>}
          <option value={60}>{t('options.interval60')}</option>
          <option value={300}>{t('options.interval300')}</option>
        </select>
      </label>
      <small className="build-info">
        {BUILD_TIME ? (
          <time dateTime={BUILD_TIME} dir="auto" title={buildLabel}>
            {buildLabel}
          </time>
        ) : (
          buildLabel
        )}
      </small>
    </section>
  );
}
