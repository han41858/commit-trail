import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatDateTime, formatNumber } from './format';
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
