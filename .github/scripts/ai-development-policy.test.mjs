import assert from 'node:assert/strict';
import test from 'node:test';
import { preparePolicy } from '../ai-development/prepare-policy.mjs';

const image =
  'ghcr.io/han41858/commit-trail-validation@sha256:' + 'a'.repeat(64);
const host = 'commit-trail-preview-han41858.vercel.app';

test('candidate policy requires a pinned validation image and narrowly scoped Preview host', () => {
  assert.throws(() => preparePolicy('node:24', host), /digest-pinned/);
  assert.throws(() => preparePolicy(image, 'vercel.app'), /scoped/);
  const policy = preparePolicy(image, host);
  assert.deepEqual(policy.preview, { environment: 'Preview', host });
  assert.deepEqual(policy.ci, { workflow: 'ci.yml', jobs: ['테스트 및 빌드'] });
  assert.equal(policy.sequential, true);
  assert.equal(policy.closeParent, undefined);
  assert.ok(
    policy.checks.every(({ command }) =>
      command.includes('cmp package-lock.json'),
    ),
  );
});
