import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  defaultViewOptions,
  parseViewOptions,
  readViewOptions,
  saveViewOptions,
  VIEW_OPTIONS_KEY,
} from './viewOptions';

test('legacy view options default only the missing language field', () => {
  assert.deepEqual(
    parseViewOptions(
      JSON.stringify({ theme: 'light', autoRefresh: false, interval: 60 }),
    ),
    { theme: 'light', language: 'system', autoRefresh: false, interval: 60 },
  );
  assert.deepEqual(
    parseViewOptions(JSON.stringify({ theme: 'dark', interval: null })),
    {
      theme: 'dark',
      language: 'system',
      autoRefresh: true,
      interval: null,
    },
  );
});
test('missing, malformed or unknown view options fall back per field', () => {
  for (const raw of [null, '', '{', 'null', '"dark"', '[]'])
    assert.deepEqual(parseViewOptions(raw), defaultViewOptions());
  assert.deepEqual(
    parseViewOptions(
      JSON.stringify({ theme: 'sepia', autoRefresh: 'no', interval: 45 }),
    ),
    defaultViewOptions(),
  );
  assert.deepEqual(
    parseViewOptions(
      JSON.stringify({ theme: 'light', autoRefresh: 1, interval: '60' }),
    ),
    { ...defaultViewOptions(), theme: 'light' },
  );
});

test('language settings are validated without changing other fields', () => {
  const other = { theme: 'light', autoRefresh: false, interval: 30 };
  for (const language of ['system', 'en', 'ko']) {
    const saved = { ...other, language };
    assert.deepEqual(parseViewOptions(JSON.stringify(saved)), saved);
  }
  for (const language of ['ko-KR', 'fr', 'constructor', 1, {}, null]) {
    assert.deepEqual(parseViewOptions(JSON.stringify({ ...other, language })), {
      ...other,
      language: 'system',
    });
  }
});

test('view options round trip through the existing key and tolerate blocked storage', (t) => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const stored = new Map<string, string>();
  let blocked = false;
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem(key: string) {
        if (blocked) throw new Error('Storage blocked');
        return stored.get(key) ?? null;
      },
      setItem(key: string, value: string) {
        if (blocked) throw new Error('Storage blocked');
        stored.set(key, value);
      },
    },
  });
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'localStorage', previous);
    else Reflect.deleteProperty(globalThis, 'localStorage');
  });

  const options = { ...defaultViewOptions(), language: 'ko' } as const;
  saveViewOptions(options);
  assert.deepEqual([...stored.keys()], [VIEW_OPTIONS_KEY]);
  assert.deepEqual(readViewOptions(), options);

  blocked = true;
  assert.deepEqual(readViewOptions(), defaultViewOptions());
  assert.doesNotThrow(() => saveViewOptions({ ...options, language: 'en' }));
  blocked = false;
  assert.deepEqual(readViewOptions(), options);
});
