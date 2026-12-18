import { test } from 'node:test';
import assert from 'node:assert/strict';
import { retryLabel } from '../refresh/useRetryCountdown';
import { formatClockTime, formatDateTime, formatNumber } from './format';
import { resolveLanguage } from './language';
import { formatMessage, resources, translate, type Message } from './messages';

const both = ['en', 'ko'] as const;

test('system language follows browser preference order among enabled languages', () => {
  assert.equal(
    resolveLanguage('system', { languages: ['fr', 'ko-KR', 'en-US'] }, both),
    'ko',
  );
  assert.equal(
    resolveLanguage('system', { languages: ['en-GB', 'ko-KR'] }, both),
    'en',
  );
});

test('system language falls back to the single browser language or English', () => {
  assert.equal(
    resolveLanguage('system', { languages: [], language: 'KO-kr' }, both),
    'ko',
  );
  assert.equal(
    resolveLanguage('system', { languages: ['de', 'ja'] }, both),
    'en',
  );
  assert.equal(resolveLanguage('system'), 'en');
});

test('the rollout keeps Korean opt-in, and explicit choices override system preferences', () => {
  const preferences = { languages: ['ko-KR', 'en-US'] };
  assert.equal(resolveLanguage('system', { language: 'ko-KR' }), 'en');
  assert.equal(resolveLanguage('en', preferences, both), 'en');
  assert.equal(resolveLanguage('ko', { languages: ['en-GB'] }), 'ko');
});

test('each resource has the same message keys and parameter names as English', () => {
  const parameters = (template: string) =>
    [...new Set(template.match(/\{\w+\}/g))].sort();
  for (const [language, resource] of Object.entries(resources)) {
    assert.deepEqual(
      Object.keys(resource).sort(),
      Object.keys(resources.en).sort(),
    );
    for (const key of Object.keys(
      resources.en,
    ) as (keyof typeof resources.en)[]) {
      assert.ok(resource[key].trim(), `${language}: ${key}`);
      assert.deepEqual(
        parameters(resource[key]),
        parameters(resources.en[key]),
        `${language}: ${key}`,
      );
    }
  }
});

test('a stored message descriptor can be rendered in either language', () => {
  const message: Message = {
    key: 'options.builtAt',
    params: { dateTime: '00:05' },
  };
  assert.equal(formatMessage('en', message), 'Built at 00:05');
  assert.equal(formatMessage('ko', message), '빌드 시각: 00:05');
  assert.equal(
    translate('ko', message.key, message.params),
    '빌드 시각: 00:05',
  );
  assert.equal(translate('ko', 'options.systemLanguage'), '시스템 언어');
});

test('Intl helpers use the supplied language and formatting options', () => {
  const date = new Date('2026-01-02T00:05:00Z');
  const dateOptions = { dateStyle: 'long', timeZone: 'UTC' } as const;
  assert.equal(
    formatDateTime('ko', date, dateOptions),
    new Intl.DateTimeFormat('ko', dateOptions).format(date),
  );
  assert.notEqual(
    formatDateTime('ko', date, dateOptions),
    formatDateTime('en', date, dateOptions),
  );
  assert.equal(
    formatDateTime('en', date, {
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
      timeZone: 'UTC',
    }),
    '00:05',
  );
  assert.equal(formatNumber('en', 1234, { useGrouping: false }), '1234');
});

test('status messages format grouped counts and local 24-hour times in both languages', () => {
  const completed = new Date(2026, 0, 2, 0, 5, 9).getTime();
  for (const language of both) {
    assert.equal(formatClockTime(language, completed), '00:05:09');
    assert.equal(
      translate(language, 'status.commits', {
        count: formatNumber(language, 12345),
      }),
      language === 'en' ? '12,345 commits' : '커밋 12,345개',
    );
    assert.equal(
      translate(language, 'status.updated', {
        time: formatClockTime(language, completed),
      }),
      language === 'en' ? 'Updated 00:05:09' : '00:05:09 갱신 완료',
    );
  }
});

test('Owner headings preserve the login and counts indicate remaining pages', () => {
  const owner = 'example-owner';
  assert.equal(
    translate('en', 'owner.heading', { owner }),
    'Repositories for example-owner',
  );
  assert.equal(
    translate('ko', 'owner.heading', { owner }),
    'example-owner의 저장소',
  );
  for (const language of both) {
    const count = formatNumber(language, 1234);
    assert.equal(
      translate(language, 'owner.count', { count }),
      language === 'en' ? '(1,234)' : '(1,234개)',
    );
    assert.equal(
      translate(language, 'owner.partialCount', { count }),
      language === 'en' ? '(1,234+)' : '(1,234개 이상)',
    );
  }
});

test('retry labels keep the existing unit thresholds for each display', () => {
  assert.equal(retryLabel(0, 'en'), 'Retry');
  assert.equal(retryLabel(0, 'ko'), '다시 시도');
  assert.equal(retryLabel(59, 'en'), 'Retry in 59s');
  assert.equal(retryLabel(59, 'ko'), '59초 후 다시 시도');
  assert.equal(retryLabel(61, 'en'), 'Retry in 2m');
  assert.equal(retryLabel(61, 'ko'), '2분 후 다시 시도');
  assert.equal(retryLabel(1234, 'en', 'seconds'), 'Retry in 1,234s');
  assert.equal(retryLabel(1234, 'ko', 'seconds'), '1,234초 후 다시 시도');
});

test('a refresh error follows the display language without changing diagnostic details', () => {
  const fallback: Message = { key: 'refresh.failed' };
  const failure: Message = {
    key: 'refresh.failureDetail',
    params: { detail: 'HTTP 503' },
  };
  assert.equal(formatMessage('en', fallback), 'Refresh failed');
  assert.equal(formatMessage('ko', fallback), '갱신 실패');
  assert.equal(formatMessage('en', failure), 'Refresh failed: HTTP 503');
  assert.equal(formatMessage('ko', failure), '갱신 실패: HTTP 503');
});
