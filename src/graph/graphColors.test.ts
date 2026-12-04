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

test('fixed colors follow exact branch roles across repositories', () => {
  // Named branches outside the fixed roles retain their pre-change indices.
  const repositories = [
    {
      repository: 'Team/One',
      defaultName: 'trunk',
      hashed: { trunk: 3, 'topic-1': 0, Main: 2, Master: 1 },
    },
    {
      repository: 'Team/Two',
      defaultName: 'stable',
      hashed: { stable: 6, 'topic-1': 6, Main: 0, Master: 3 },
    },
  ];
  for (const { repository, defaultName, hashed } of repositories) {
    const names = ['main', 'master', ...Object.keys(hashed)];
    const branches = names.map((name) => ref(name, name));
    for (const defaultBranch of [defaultName, 'main', 'master', undefined]) {
      const colors = graphColors(
        [],
        branches,
        'topic-1',
        undefined,
        defaultBranch,
        repository,
      );
      assert.deepEqual(
        Object.fromEntries(colors.branches),
        {
          ...hashed,
          main: 0,
          master: 1,
          ...(defaultBranch === defaultName ? { [defaultName]: 2 } : {}),
        },
        `${repository}, default: ${defaultBranch}`,
      );
    }
  }
});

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

test('anonymous merged paths keep their node and merge colors when older parents load', () => {
  const branches = [ref('main', 'm')];
  const first = [
    c('m', 'b', 'f'),
    c('b', 'root'),
    c('f', 'g'),
    c('g', 'h'),
    c('root'),
  ];
  const before = graphColors(first, branches, 'main');
  const after = graphColors([...first, c('h', 'root')], branches, 'main');
  const color = before.nodes.get('f');
  assert.notEqual(color, undefined);

  // The old keys 'g' and 'h' hash to different palette indices.
  for (const sha of ['f', 'g']) {
    assert.equal(before.paths.nodes.get(sha), 'f');
    assert.equal(before.nodes.get(sha), color);
  }
  for (const sha of ['f', 'g', 'h']) {
    assert.equal(after.paths.nodes.get(sha), 'f');
    assert.equal(after.nodes.get(sha), color);
  }
  assert.equal(before.edges.get('m:f'), color);
  assert.equal(after.edges.get('m:f'), color);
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
  const branches = [
    ref('main', 'm'),
    ref('master', 'legacy'),
    ref('trunk', 'd'),
    ref('topic-1', 'w'),
  ];
  const first = [
    c('m', 'm-old', 'legacy', 'd', 'w'),
    c('legacy', 'legacy-old'),
    c('d', 'd-old'),
    c('w', 'w-old'),
  ];
  const full = [
    ...first,
    ...branches.map(({ commit: { sha } }) => c(`${sha}-old`, 'root')),
    c('root', 'ancestor'),
    c('ancestor'),
  ];
  const colorize = (history: Commit[], base: string) =>
    graphColors(history, branches, base, undefined, 'trunk', 'Team/One');
  const before = colorize(first, 'main');

  for (const { name: base } of branches) {
    for (const history of [first, full]) {
      const colors = colorize(history, base);
      assert.deepEqual(colors.branches, before.branches);
      for (const {
        name,
        commit: { sha },
      } of branches) {
        const color = before.branches.get(name);
        assert.equal(colors.nodes.get(sha), color);
        assert.equal(colors.nodes.get(`${sha}-old`), color);
        assert.equal(colors.edges.get(`${sha}:${sha}-old`), color);
        if (sha !== 'm') assert.equal(colors.edges.get(`m:${sha}`), color);
        if (history === full)
          assert.equal(colors.edges.get(`${sha}-old:root`), color);
      }
      if (history === full) {
        const main = before.branches.get('main');
        assert.equal(colors.nodes.get('root'), main);
        assert.equal(colors.edges.get('root:ancestor'), main);
      }
    }
  }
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
