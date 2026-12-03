import { test } from 'node:test';
import assert from 'node:assert/strict';
import { graphColors } from './graphColors';
import type { Branch, Commit } from '../shared/model';

const c = (sha: string, ...parents: string[]): Commit => ({
  sha,
  parents: parents.map((sha) => ({ sha })),
  commit: { message: sha, author: null, committer: null },
  html_url: '',
});

const ref = (name: string, sha: string): Branch => ({ name, commit: { sha } });
const refs = [ref('main', 'm'), ref('feature', 'f')];

test('side paths and their merge connectors keep one color until joining the base', () => {
  const commits = [
    c('m', 'b', 'f'),
    c('b', 'root'),
    c('f', 'g'),
    c('g', 'root'),
    c('root'),
  ];
  const colors = graphColors(commits, refs, 'main');
  const feature = colors.branches.get('feature')!;
  const path = colors.paths.branches.get('feature');

  assert.notEqual(feature, colors.branches.get('main'));
  for (const sha of ['f', 'g']) {
    assert.equal(colors.nodes.get(sha), feature);
    assert.equal(colors.paths.nodes.get(sha), path);
  }
  for (const edge of ['m:f', 'f:g', 'g:root']) {
    assert.equal(colors.edges.get(edge), feature);
    assert.equal(colors.paths.edges.get(edge), path);
  }
  for (const sha of ['m', 'b'])
    assert.equal(colors.nodes.get(sha), colors.branches.get('main'));
  assert.equal(colors.nodes.get('root'), colors.branches.get('main'));
  assert.notEqual(colors.paths.nodes.get('root'), path);
});

test('pagination fills parent reservations and colors the expanded paths deterministically', () => {
  const first = [c('m', 'base'), c('f', 'unloaded')];
  const before = graphColors(first, refs, 'main');
  const next = [...first, c('base'), c('unloaded', 'older'), c('older')];
  const after = graphColors(next, refs, 'main');
  const fresh = graphColors([...next].reverse(), [...refs].reverse(), 'main');

  assert.equal(before.nodes.get('unloaded'), before.nodes.get('f'));
  for (const sha of ['f', 'unloaded', 'older']) {
    assert.equal(after.nodes.get(sha), after.branches.get('feature'));
    assert.equal(after.paths.nodes.get(sha), after.paths.nodes.get('f'));
  }
  assert.deepEqual(after.branches, before.branches);
  for (const kind of ['nodes', 'edges', 'branches'] as const)
    assert.deepEqual(after[kind], fresh[kind]);
});

test('a late reference inside anonymous merged history is an alias of that path', () => {
  const commits = [
    c('m', 'b', 'f'),
    c('b', 'root'),
    c('f', 'g'),
    c('g', 'root'),
    c('root'),
  ];
  const before = graphColors(commits, [ref('main', 'm')], 'main');
  const after = graphColors(
    commits,
    [ref('middle-alias', 'g'), ref('main', 'm')],
    'main',
  );

  for (const sha of ['f', 'g']) {
    assert.equal(after.paths.nodes.get(sha), before.paths.nodes.get(sha));
  }
  assert.equal(
    after.paths.branches.get('middle-alias'),
    after.paths.nodes.get('f'),
  );
  assert.equal(after.branches.get('middle-alias'), after.nodes.get('g'));
  assert.equal(after.edges.get('m:f'), before.edges.get('m:f'));
});

test('branch badges and exclusive paths retain their colors across base changes and pagination', () => {
  const repository = 'han41858/money-flow';
  const branches = [ref('main', 'm'), ref('dev', 'd')];
  const first = [c('d', 'older-dev'), c('m', 'older-main')];
  const full = [
    ...first,
    c('older-dev', 'root'),
    c('older-main', 'root'),
    c('root', 'ancestor'),
    c('ancestor'),
  ];
  const before = graphColors(
    first,
    branches,
    'main',
    undefined,
    'dev',
    repository,
  );
  const dev = before.branches.get('dev');
  for (const base of ['main', 'dev']) {
    for (const history of [first, full]) {
      const colors = graphColors(
        history,
        branches,
        base,
        undefined,
        'dev',
        repository,
      );
      assert.deepEqual(colors.branches, before.branches);
      assert.equal(colors.nodes.get('d'), dev);
      assert.equal(colors.nodes.get('older-dev'), dev);
      assert.equal(colors.edges.get('d:older-dev'), dev);
    }
  }
  const after = graphColors(
    full,
    branches,
    'dev',
    undefined,
    'dev',
    repository,
  );
  const main = before.branches.get('main');
  assert.equal(after.nodes.get('root'), main);
  assert.equal(after.edges.get('root:ancestor'), main);
  assert.equal(after.edges.get('older-dev:root'), dev);
});

test('same-head aliases keep individual badge colors over one shared path', () => {
  const commits = [c('d', 'root'), c('root')];
  const branches = [ref('main', 'd'), ref('dev', 'd')];
  const colors = graphColors(commits, branches, 'main');
  assert.notEqual(colors.branches.get('main'), colors.branches.get('dev'));
  assert.equal(colors.nodes.get('d'), colors.branches.get('main'));
  assert.equal(colors.edges.get('d:root'), colors.branches.get('main'));
  const advanced = graphColors(
    [c('next', 'd'), ...commits],
    [ref('dev', 'd'), ref('main', 'next')],
    'dev',
  );
  assert.deepEqual(advanced.branches, colors.branches);
  assert.equal(advanced.nodes.get('next'), colors.branches.get('main'));
  assert.equal(advanced.nodes.get('d'), colors.branches.get('main'));
});

test('a branch created at the repository default head keeps the default trunk colored', () => {
  const trunk = [c('d', 'older'), c('older', 'root'), c('root')];
  const branches = [ref('dev', 'd'), ref('main', 'root')];
  const before = graphColors(trunk, branches, 'main', undefined, 'dev');
  const next = [c('work', 'd'), ...trunk];
  const refs = [...branches, ref('feature', 'work')];
  for (const base of ['main', 'dev', 'feature']) {
    const after = graphColors(next, refs, base, undefined, 'dev');
    assert.deepEqual(
      trunk.map(({ sha }) => after.nodes.get(sha)),
      trunk.map(({ sha }) => before.nodes.get(sha)),
    );
    assert.equal(after.edges.get('d:older'), before.branches.get('dev'));
    assert.equal(after.edges.get('work:d'), after.branches.get('feature'));
  }
});

test('shared history uses main, then master, then the repository default', () => {
  const commits = [
    c('m', 'root'),
    c('legacy', 'root'),
    c('d', 'root'),
    c('root'),
  ];
  const branches = [ref('dev', 'd'), ref('master', 'legacy'), ref('main', 'm')];
  for (const [index, { name }] of branches.entries()) {
    const refs = branches.slice(0, index + 1);
    for (const base of refs) {
      const colors = graphColors(commits, refs, base.name, undefined, 'dev');
      assert.equal(colors.nodes.get('root'), colors.branches.get(name));
    }
  }
});
