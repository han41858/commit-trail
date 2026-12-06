import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  HISTORY_RESPONSE_LIMIT,
  HistoryCommitPages,
} from './HistoryCommitPages';

const sha = 'a'.repeat(40);
const response = (message: string) =>
  new Response(JSON.stringify([{ sha, commit: { message } }]));

test('immutable history pages use bounded LRU without losing shared requests', async (t) => {
  const original = fetch,
    pages = new HistoryCommitPages(),
    signal = new AbortController().signal,
    requests: number[] = [];
  t.after(() => {
    globalThis.fetch = original;
  });
  globalThis.fetch = async (input) => {
    const page = Number(new URL(String(input)).searchParams.get('page'));
    requests.push(page);
    return response(String(page));
  };
  const get = (page: number) => pages.get('a/b', sha, page, '', signal);
  const first = get(1);
  assert.equal(get(1), first);
  const hot = await first;
  for (let page = 2; page <= HISTORY_RESPONSE_LIMIT; page++) await get(page);
  assert.equal(await get(1), hot);
  await get(HISTORY_RESPONSE_LIMIT + 1);
  assert.equal(await get(1), hot);
  assert.equal((await get(2)).data[0].commit.message, '2');
  assert.deepEqual(requests.slice(-2), [HISTORY_RESPONSE_LIMIT + 1, 2]);
});

test('a completion from before reset cannot populate a fresh traversal', async (t) => {
  const original = fetch,
    pages = new HistoryCommitPages(),
    signal = new AbortController().signal;
  t.after(() => {
    globalThis.fetch = original;
  });
  let finish!: (result: Response) => void;
  const stale = new Promise<Response>((resolve) => {
    finish = resolve;
  });
  globalThis.fetch = async (input) =>
    new URL(String(input)).pathname.includes('/a/old/')
      ? stale
      : response('fresh');
  const old = pages.get('a/old', sha, 1, '', signal);
  pages.reset();
  const fresh = await pages.get('a/new', sha, 1, '', signal);
  finish(response('old'));
  assert.equal((await old).data[0].commit.message, 'old');
  assert.equal(fresh.data[0].commit.message, 'fresh');
  assert.equal(await pages.get('a/new', sha, 1, '', signal), fresh);
});
