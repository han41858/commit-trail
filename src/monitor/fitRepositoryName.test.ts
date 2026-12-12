import test from 'node:test';
import assert from 'node:assert/strict';
import { fitRepositoryName } from './fitRepositoryName';

const measure = (text: string) => text.length;

test('a wider column restores the whole name, including at an exact fit', () => {
  const name = 'owner/repository';
  assert.notEqual(fitRepositoryName(name, name.length - 1, measure), name);
  assert.equal(fitRepositoryName(name, name.length, measure), name);
  assert.equal(fitRepositoryName(name, name.length + 1, measure), name);
});

test('a middle ellipsis keeps similar names distinguishable', () => {
  assert.equal(
    fitRepositoryName('org/namespace-feature-debug', 7, measure),
    'org…bug',
  );
  assert.equal(
    fitRepositoryName('org/namespace-feature-release', 7, measure),
    'org…ase',
  );
});

test('a narrow name keeps the suffix when only one letter fits', () => {
  assert.equal(fitRepositoryName('org/repo', 2, measure), '…o');
  assert.equal(fitRepositoryName('org/repo', 1, measure), '…');
  assert.equal(fitRepositoryName('org/repo', 0, measure), '');
});

test('fits measured glyph widths, not a character count', () => {
  const proportional = (text: string) =>
    [...text].reduce((width, glyph) => width + (glyph === 'w' ? 4 : 1), 0);
  // At 8px only one of the two balanced three-letter candidates fits.
  assert.equal(fitRepositoryName('wwwwiiii', 8, proportional), 'w…ii');
  assert.equal(fitRepositoryName('iiiiwwww', 8, proportional), 'ii…w');
  assert.equal(fitRepositoryName('wwwwiiii', 11, proportional), 'ww…ii');
});
