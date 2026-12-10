import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  inspectDeployment,
  publishRelease,
  pruneProductionReleases,
  releaseTag,
  serviceConfig,
} from './release.mjs';

test('release entrypoint delegates deployment events to guarded release workflow', () => {
  const entry = readFileSync(
    new URL('../workflows/production-release.yml', import.meta.url),
    'utf8',
  );
  const workflow = readFileSync(
    new URL('../workflows/release.yml', import.meta.url),
    'utf8',
  );
  assert.match(entry, /on:\s+deployment_status:/);
  assert.match(entry, /uses: \.\/\.github\/workflows\/release\.yml/);
  assert.match(
    workflow,
    /github\.event\.deployment\.environment == 'Production'/,
  );
  assert.match(
    workflow,
    /ref: \$\{\{ needs\.inspect\.outputs\.automation_sha \}\}/,
  );
  assert.match(workflow, /if: needs\.inspect\.outputs\.eligible == 'true'/);
});

const SHA = 'a'.repeat(40),
  OTHER = 'b'.repeat(40);
const bot = { id: 35613825, login: 'vercel[bot]', type: 'Bot' };
const error = (status) =>
  Object.assign(new Error(`HTTP ${status}`), { status });

function fixture() {
  const state = {
    deployment: {
      id: 42,
      sha: SHA,
      ref: 'main',
      environment: 'Production',
      production_environment: true,
      transient_environment: false,
      creator: bot,
    },
    status: {
      id: 99,
      state: 'success',
      creator: bot,
      created_at: '2026-10-30T14:45:12Z',
      environment_url: 'https://commit-trail-abc-han41858.vercel.app',
      log_url: 'https://commit-trail-abc-han41858.vercel.app',
      target_url: 'https://commit-trail-abc-han41858.vercel.app',
    },
    commitStatuses: [
      {
        state: 'success',
        context: 'Vercel',
        creator: bot,
        target_url: 'https://vercel.com/han41858/commit-trail/Abc123',
      },
    ],
    comparison: 'ahead',
    refs: [],
    releases: [],
    calls: [],
    failNotes: false,
    failRelease: false,
    failDelete: false,
    nextReleaseId: 1,
  };
  const context = {
    repo: { owner: 'han41858', repo: 'commit-trail' },
    eventName: 'deployment_status',
    ref: 'refs/heads/main',
    payload: {
      sender: bot,
      deployment: { id: 42, sha: SHA },
      deployment_status: { id: 99, state: 'success' },
      repository: { default_branch: 'main' },
    },
  };
  const wrap = (name, fn) => async (args) => {
    state.calls.push({ name, args });
    return { data: await fn(args) };
  };
  const repos = {
    getDeployment: wrap('getDeployment', () => state.deployment),
    getDeploymentStatus: wrap('getDeploymentStatus', () => state.status),
    listDeploymentStatuses: wrap(
      'listDeploymentStatuses',
      () => state.statuses || [state.status],
    ),
    compareCommits: wrap('compareCommits', () => ({
      status: state.comparison,
    })),
    listCommitStatusesForRef: wrap(
      'listCommitStatusesForRef',
      () => state.commitStatuses,
    ),
    listReleases: wrap('listReleases', () => structuredClone(state.releases)),
    getRelease: wrap('getRelease', ({ release_id }) => {
      if (state.failReleaseRead) throw error(state.failReleaseRead);
      const release = state.releases.find((item) => item.id === release_id);
      if (!release) throw error(404);
      return structuredClone(release);
    }),
    generateReleaseNotes: wrap('generateReleaseNotes', () => {
      if (state.failNotes) throw error(503);
      return { body: '## Changes\n- Verified application changes' };
    }),
    createRelease: wrap('createRelease', (args) => {
      if (state.failRelease) throw error(503);
      if (state.releaseRace) {
        state.releases.push({
          ...args,
          id: state.nextReleaseId++,
          html_url:
            'https://github.com/han41858/commit-trail/releases/existing',
        });
        state.releaseRace = false;
        throw error(422);
      }
      const release = {
        ...args,
        id: state.nextReleaseId++,
        html_url: `https://github.com/han41858/commit-trail/releases/tag/${args.tag_name}`,
      };
      state.releases.push(release);
      return release;
    }),
    getReleaseByTag: wrap('getReleaseByTag', ({ tag }) => {
      const release = state.releases.find((r) => r.tag_name === tag);
      if (!release) throw error(404);
      return release;
    }),
    deleteRelease: wrap('deleteRelease', ({ release_id }) => {
      if (state.failDelete || state.failDeleteId === release_id)
        throw error(503);
      const index = state.releases.findIndex(
        (release) => release.id === release_id,
      );
      if (index < 0) throw error(404);
      state.releases.splice(index, 1);
      return {};
    }),
  };
  const git = {
    listMatchingRefs: wrap('listMatchingRefs', () => state.refs),
    getRef: wrap('getRef', ({ ref }) => {
      const item = state.refs.find((item) => item.ref === `refs/${ref}`);
      if (!item) throw error(404);
      return item;
    }),
    createRef: wrap('createRef', ({ ref, sha }) => {
      if (state.protectedTag) throw error(422);
      if (state.tagRace) {
        state.refs.push({
          ref,
          object: { type: 'commit', sha: state.tagRace },
        });
        state.tagRace = null;
        throw error(422);
      }
      const item = { ref, object: { type: 'commit', sha } };
      state.refs.push(item);
      return item;
    }),
    deleteRef: wrap('deleteRef', ({ ref }) => {
      if (state.failDeleteRef?.ref === ref) throw state.failDeleteRef.error;
      const index = state.refs.findIndex((item) => item.ref === `refs/${ref}`);
      if (index < 0)
        throw Object.assign(new Error('Reference does not exist'), {
          status: 422,
        });
      state.refs.splice(index, 1);
      return {};
    }),
    getTag: wrap('getTag', ({ tag_sha }) => ({
      object: state.annotated[tag_sha],
    })),
  };
  const github = {
    rest: { repos, git },
    paginate: async (fn, args) => (await fn(args)).data,
  };
  const core = { info() {} };
  const settings = {
    VERCEL_TEAM: 'han41858',
    VERCEL_PROJECT: 'commit-trail',
    PRODUCTION_URL: 'https://commit-trail-view.vercel.app/',
  };
  const api = { github, context, core, settings };
  return {
    state,
    context,
    api,
    writes: () =>
      state.calls.filter((call) =>
        ['createRef', 'createRelease', 'deleteRelease', 'deleteRef'].includes(
          call.name,
        ),
      ),
  };
}

test('Korean release timestamps preserve seconds and roll over midnight and year', () => {
  assert.equal(releaseTag('2026-10-30T14:45:12Z'), 'rel-20261030234512');
  assert.equal(releaseTag('2026-10-30T15:00:00Z'), 'rel-20261031000000');
  assert.equal(releaseTag('2026-12-31T15:00:00Z'), 'rel-20270101000000');
});

test('a verified Vercel Production success creates a tag on the deployed SHA and release notes', async () => {
  const f = fixture();
  f.context.payload.deployment.sha = OTHER;
  const result = await publishRelease(f.api);
  assert.equal(result.created, true);
  assert.equal(result.tag, 'rel-20261030234512');
  assert.equal(f.state.refs[0].object.sha, SHA);
  const release = f.state.releases[0];
  assert.equal(release.target_commitish, SHA);
  assert.equal(release.make_latest, 'true');
  assert.match(release.body, /commit-trail-view\.vercel\.app/);
  assert.match(release.body, /Verified application changes/);
  assert.match(release.body, /commit-trail-deployment:42/);
  assert.match(release.body, /commit-trail-abc-han41858\.vercel\.app/);
  assert.match(release.body, /vercel\.com\/han41858\/commit-trail\/Abc123/);
});

test('a redeployment of the same commit reuses its original release and tag', async () => {
  const f = fixture();
  const first = await publishRelease(f.api),
    originalRef = structuredClone(f.state.refs),
    originalRelease = structuredClone(f.state.releases);
  Object.assign(f.state.status, {
    id: 100,
    created_at: '2026-10-30T15:45:12Z',
    environment_url: 'https://commit-trail-def-han41858.vercel.app',
    log_url: 'https://commit-trail-def-han41858.vercel.app',
    target_url: 'https://commit-trail-def-han41858.vercel.app',
  });
  f.context.payload.deployment_status.id = 100;
  f.state.commitStatuses.unshift({
    ...f.state.commitStatuses[0],
    target_url: 'https://vercel.com/han41858/commit-trail/Def456',
  });
  f.state.calls = [];
  const redeployed = await publishRelease(f.api);
  assert.equal(redeployed.reused, true);
  assert.equal(redeployed.tag, first.tag);
  assert.equal(f.writes().length, 0);
  assert.deepEqual(f.state.refs, originalRef);
  assert.deepEqual(f.state.releases, originalRelease);
});

test('Preview success never creates tags or releases', async () => {
  const f = fixture();
  f.state.deployment.environment = 'Preview';
  f.state.deployment.production_environment = false;
  assert.equal((await publishRelease(f.api)).eligible, false);
  assert.equal(f.writes().length, 0);
});

test('the renamed public Production domain is accepted and recorded in release notes', async () => {
  const f = fixture();
  f.state.status.environment_url = 'https://commit-trail-view.vercel.app/';
  const result = await publishRelease(f.api);
  assert.equal(result.created, true);
  assert.match(
    f.state.releases[0].body,
    /Production: https:\/\/commit-trail-view\.vercel\.app\//,
  );
  assert.match(
    f.state.releases[0].body,
    /github\.com\/han41858\/commit-trail\/commit\//,
  );
});

test('missing or empty deployment service settings fail before any read or write', async () => {
  for (const name of ['VERCEL_TEAM', 'VERCEL_PROJECT', 'PRODUCTION_URL']) {
    for (const value of [undefined, '', '   ']) {
      for (const manual of [false, true]) {
        const f = fixture();
        if (manual) {
          f.context.eventName = 'workflow_dispatch';
          f.context.payload.inputs = { deployment_id: '42', dry_run: 'false' };
        }
        if (value === undefined) delete f.api.settings[name];
        else f.api.settings[name] = value;
        const missing = new RegExp(`Missing release configuration: ${name}`);
        await assert.rejects(inspectDeployment(f.api), missing);
        await assert.rejects(publishRelease(f.api), missing);
        assert.equal(f.state.calls.length, 0);
      }
    }
  }
  const f = fixture();
  f.api.settings = null;
  await assert.rejects(publishRelease(f.api), /Missing release configuration/);
  assert.equal(f.state.calls.length, 0);
});

test('deployment service settings are used as given and malformed values are rejected', async () => {
  const f = fixture();
  Object.assign(f.api.settings, {
    VERCEL_TEAM: 'other-team',
    VERCEL_PROJECT: 'other-app',
    PRODUCTION_URL: 'https://other-app.example/',
  });
  await assert.rejects(
    publishRelease(f.api),
    /expected Vercel team and project/,
  );
  f.state.commitStatuses[0].target_url =
    'https://vercel.com/other-team/other-app/Abc123';
  await assert.rejects(publishRelease(f.api), /Unexpected deployment URL/);
  assert.equal(f.writes().length, 0);
  f.state.status.environment_url =
    'https://other-app-abc-other-team.vercel.app';
  assert.equal((await publishRelease(f.api)).created, true);
  assert.match(
    f.state.releases[0].body,
    /Production: https:\/\/other-app\.example\//,
  );
  for (const [name, value] of [
    ['VERCEL_TEAM', 'han41858|.*'],
    ['VERCEL_PROJECT', 'commit-trail/other'],
    ['PRODUCTION_URL', 'commit-trail-view.vercel.app'],
    ['PRODUCTION_URL', 'http://commit-trail-view.vercel.app/'],
    ['PRODUCTION_URL', 'https://user@commit-trail-view.vercel.app/'],
    ['PRODUCTION_URL', 'https://commit-trail-view.vercel.app/path'],
  ]) {
    const other = fixture();
    other.api.settings[name] = value;
    await assert.rejects(
      publishRelease(other.api),
      new RegExp(`Invalid release configuration: ${name}`),
    );
    assert.equal(other.state.calls.length, 0);
  }
});

test('release settings live in one file that the script reads without workflow input', async () => {
  const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
  const settings = JSON.parse(read('./release.config.json'));
  assert.deepEqual(Object.keys(settings), [
    'VERCEL_TEAM',
    'VERCEL_PROJECT',
    'PRODUCTION_URL',
  ]);
  assert.equal(serviceConfig(settings).productionUrl, settings.PRODUCTION_URL);

  // A re-run of an older run uses its old workflow file with this script, so
  // the call without settings must keep working.
  const workflow = read('../workflows/release.yml');
  assert.match(workflow, /inspectDeployment\(\{ github, context, core \}\)/);
  assert.match(workflow, /publishRelease\(\{ github, context, core \}\)/);
  const f = fixture();
  delete f.api.settings;
  assert.equal((await inspectDeployment(f.api)).eligible, true);
  assert.equal((await publishRelease(f.api)).created, true);
  assert.ok(f.state.releases[0].body.includes(settings.PRODUCTION_URL));

  const names = /VERCEL_TEAM|VERCEL_PROJECT|PRODUCTION_URL/;
  assert.doesNotMatch(workflow, names);
  assert.doesNotMatch(read('../workflows/production-release.yml'), names);
  assert.doesNotMatch(
    read('./release.mjs'),
    /han41858\\?\.vercel|commit-trail-view|vercel\.com\/han41858/,
  );
});

test('Vercel Production succeeds even when GitHub production_environment is false', async () => {
  const f = fixture();
  f.state.deployment.production_environment = false;
  const result = await publishRelease(f.api);
  assert.equal(result.created, true);
  assert.equal(result.sha, SHA);
  assert.equal(f.state.releases.length, 1);
});

test('failure events and another sender cannot request release writes', async () => {
  for (const change of [
    (f) => {
      f.context.payload.deployment_status.state = 'failure';
    },
    (f) => {
      f.context.payload.sender = { id: 1, login: 'other', type: 'User' };
    },
  ]) {
    const f = fixture();
    change(f);
    assert.equal((await publishRelease(f.api)).eligible, false);
    assert.equal(f.state.calls.length, 0);
  }
});

test('persisted deployment and success status must both belong to the Vercel bot', async () => {
  for (const key of ['deployment', 'status']) {
    const f = fixture();
    f.state[key].creator = { ...bot, id: 1 };
    await assert.rejects(publishRelease(f.api), /Vercel/);
    assert.equal(f.writes().length, 0);
  }
});

test('another project or team cannot publish this repository release', async () => {
  for (const url of [
    'https://vercel.com/other/commit-trail/Abc123',
    'https://vercel.com/han41858/other/Abc123',
    'https://vercel.com.attacker.example/han41858/commit-trail/Abc123',
    'https://vercel.com/han41858-extra/commit-trail/Abc123',
    'https://vercel.com/not-han41858/commit-trail/Abc123',
    'https://vercel.com/han-janghyuns-projects/commit-trail/Abc123',
  ]) {
    const f = fixture();
    f.state.commitStatuses[0].target_url = url;
    await assert.rejects(
      publishRelease(f.api),
      /expected Vercel team and project/,
    );
    assert.equal(f.writes().length, 0);
  }
});

test('the real Vercel deployment-status URL shape is cross-checked against its authenticated commit status', async () => {
  const f = fixture();
  assert.equal(
    (await inspectDeployment(f.api)).dashboardUrl,
    f.state.commitStatuses[0].target_url,
  );
  assert.equal(
    f.state.calls.find((call) => call.name === 'listCommitStatusesForRef').args
      .ref,
    SHA,
  );
  f.state.commitStatuses[0].creator = { ...bot, id: 1 };
  await assert.rejects(
    inspectDeployment(f.api),
    /expected Vercel team and project/,
  );
});

test('lookalike project and team deployment hosts are rejected even with a valid project commit status', async () => {
  for (const url of [
    'https://commit-trail-other-abc-han41858.vercel.app',
    'https://commit-trail-abc-han-janghyuns-projects.vercel.app',
    'https://commit-trail-abc-other-team.vercel.app',
    'https://commit-trail-abc-han418580.vercel.app',
    'https://commit-trail-abc-han41858-extra.vercel.app',
    'https://commit-trail-abc-han41858.vercel.app.attacker.example',
  ]) {
    const f = fixture();
    f.state.status.environment_url = url;
    await assert.rejects(publishRelease(f.api), /Unexpected deployment URL/);
    assert.equal(f.writes().length, 0);
  }
});

test('a production-looking event with a feature ref or a commit outside main cannot write', async () => {
  const f = fixture();
  f.state.deployment.ref = 'feature/other';
  await assert.rejects(publishRelease(f.api), /main commit/);
  for (const comparison of ['behind', 'diverged']) {
    const other = fixture();
    other.state.comparison = comparison;
    await assert.rejects(publishRelease(other.api), /not on main/);
    assert.equal(other.writes().length, 0);
  }
});

test('a SHA ref is accepted only when it equals the verified deployed main SHA', async () => {
  const f = fixture();
  f.state.deployment.ref = SHA;
  assert.equal((await inspectDeployment(f.api)).sha, SHA);
});

test('unsafe deployment URLs, timestamps, and IDs fail before any tag write', async () => {
  for (const change of [
    (f) => {
      f.state.status.environment_url = 'https://attacker.example';
    },
    (f) => {
      f.state.status.created_at = 'not a date';
    },
    (f) => {
      f.context.payload.deployment.id = '../../other';
    },
  ]) {
    const f = fixture();
    change(f);
    await assert.rejects(publishRelease(f.api));
    assert.equal(f.writes().length, 0);
  }
});

test('a duplicate event reuses its release without moving or recreating a tag', async () => {
  const f = fixture();
  const first = await publishRelease(f.api);
  f.state.calls = [];
  const second = await publishRelease(f.api);
  assert.equal(second.reused, true);
  assert.equal(second.tag, first.tag);
  assert.equal(f.writes().length, 0);
});

test('a failed release request is retried using the original orphan tag', async () => {
  const f = fixture();
  f.state.failRelease = true;
  await assert.rejects(publishRelease(f.api), /503/);
  assert.equal(f.state.refs.length, 1);
  f.state.failRelease = false;
  f.state.status.created_at = '2026-10-30T16:00:00Z';
  f.state.calls = [];
  const retried = await publishRelease(f.api);
  assert.equal(retried.tag, 'rel-20261030234512');
  assert.equal(f.state.refs.length, 1);
  assert.deepEqual(
    f.writes().map((call) => call.name),
    ['createRelease'],
  );
});

test('a failed release-notes request leaves a recoverable tag and never claims a release', async () => {
  const f = fixture();
  f.state.failNotes = true;
  await assert.rejects(publishRelease(f.api), /503/);
  assert.equal(f.state.releases.length, 0);
  f.state.failNotes = false;
  assert.equal((await publishRelease(f.api)).created, true);
  assert.equal(f.state.refs.length, 1);
});

test('timestamp collisions allocate the next second and preserve the other commit tag', async () => {
  const f = fixture();
  f.state.refs.push({
    ref: 'refs/tags/rel-20261030234512',
    object: { type: 'commit', sha: OTHER },
  });
  assert.equal((await publishRelease(f.api)).tag, 'rel-20261030234513');
  assert.equal(f.state.refs[0].object.sha, OTHER);
});

test('atomic tag creation races recover the same SHA or allocate another second', async () => {
  for (const sha of [SHA, OTHER]) {
    const f = fixture();
    f.state.tagRace = sha;
    const result = await publishRelease(f.api);
    assert.equal(
      result.tag,
      sha === SHA ? 'rel-20261030234512' : 'rel-20261030234513',
    );
    assert.equal(f.state.releases.length, 1);
  }
});

test('a tag-policy error is surfaced instead of evading the rule with another tag', async () => {
  const f = fixture();
  f.state.protectedTag = true;
  await assert.rejects(publishRelease(f.api), /422/);
  assert.equal(f.writes().length, 1);
  assert.equal(f.state.releases.length, 0);
});

test('delayed success events do not replace a newer Latest release', async () => {
  const f = fixture();
  f.state.releases.push({
    tag_name: 'rel-20261031010000',
    draft: false,
    prerelease: false,
  });
  await publishRelease(f.api);
  assert.equal(f.state.releases.at(-1).make_latest, 'false');
});

test('manual recovery defaults to dry run and cannot use an unprotected branch', async () => {
  const f = fixture();
  f.context.eventName = 'workflow_dispatch';
  f.context.ref = 'refs/heads/main';
  f.context.payload.inputs = { deployment_id: '42' };
  assert.equal((await publishRelease(f.api)).dryRun, true);
  assert.equal(f.writes().length, 0);
  f.context.ref = 'refs/heads/feature/unreviewed';
  await assert.rejects(publishRelease(f.api), /protected default branch/);
});

test('manual recovery can explicitly publish a verified successful production deployment', async () => {
  const f = fixture();
  f.context.eventName = 'workflow_dispatch';
  f.context.ref = 'refs/heads/main';
  f.context.payload.inputs = { deployment_id: '42', dry_run: 'false' };
  assert.equal((await publishRelease(f.api)).created, true);
});

test('manual retry rejects a failed deployment while allowing an inactive historical success', async () => {
  const f = fixture();
  f.context.eventName = 'workflow_dispatch';
  f.context.ref = 'refs/heads/main';
  f.context.payload.inputs = { deployment_id: '42' };
  f.state.statuses = [{ ...f.state.status, state: 'failure' }];
  assert.equal((await publishRelease(f.api)).eligible, false);
  assert.equal(f.writes().length, 0);
  f.state.statuses = [{ ...f.state.status, state: 'inactive' }, f.state.status];
  assert.equal((await publishRelease(f.api)).dryRun, true);
});

test('annotated tags resolve to the deployed commit without being rewritten', async () => {
  const f = fixture();
  f.state.refs.push({
    ref: 'refs/tags/rel-20261030230000',
    object: { type: 'tag', sha: OTHER },
  });
  f.state.annotated = { [OTHER]: { type: 'commit', sha: SHA } };
  assert.equal((await publishRelease(f.api)).tag, 'rel-20261030230000');
  assert.equal(f.state.refs[0].object.type, 'tag');
});

test('draft releases are not published or overwritten by this automation', async () => {
  const f = fixture();
  f.state.refs.push({
    ref: 'refs/tags/rel-20261030230000',
    object: { type: 'commit', sha: SHA },
  });
  f.state.releases.push({ tag_name: 'rel-20261030230000', draft: true });
  await assert.rejects(publishRelease(f.api), /reserved/);
  assert.equal(f.writes().length, 0);
});

test('a simultaneous release creation is recovered without changing its tag', async () => {
  const f = fixture();
  f.state.releaseRace = true;
  assert.equal((await publishRelease(f.api)).reused, true);
  assert.equal(f.state.refs.length, 1);
});

test('fork repositories and unrelated events cannot use release write permissions', async () => {
  const f = fixture();
  f.context.repo.owner = 'other';
  await assert.rejects(publishRelease(f.api), /Unexpected repository/);
  const other = fixture();
  other.context.eventName = 'push';
  await assert.rejects(publishRelease(other.api), /Unexpected workflow event/);
});

function managedRelease(tag, id, marker = 'commit-trail', tagCommit = OTHER) {
  return {
    id,
    tag_name: tag,
    body: [
      `<!-- ${marker}-production-release:${OTHER} -->`,
      ...(tagCommit ? [`<!-- commit-trail-release-tag:${tagCommit} -->`] : []),
    ].join('\n'),
    draft: false,
    prerelease: false,
    html_url: `https://github.com/han41858/commit-trail/releases/tag/${tag}`,
  };
}

test('production publication and cleanup preserve waiting jobs in one repository queue', () => {
  const workflow = readFileSync(
    new URL('../workflows/release.yml', import.meta.url),
    'utf8',
  );
  assert.match(
    workflow,
    /group: production-release-\$\{\{ github\.repository \}\}/,
  );
  assert.match(workflow, /cancel-in-progress: false/);
  assert.match(workflow, /queue: max/);
});

test('a successful publication keeps one release and deletes the tags of pruned releases', async () => {
  const f = fixture();
  for (const [tag, id, marker] of [
    ['rel-20261030234000', 100, 'gitstream'],
    ['rel-20261030234100', 101, 'commit-trail'],
  ]) {
    f.state.releases.push(managedRelease(tag, id, marker));
    f.state.refs.push({
      ref: `refs/tags/${tag}`,
      object: { type: 'commit', sha: OTHER },
    });
  }
  const result = await publishRelease(f.api);
  assert.equal(result.created, true);
  assert.equal(result.pruned, 2);
  assert.deepEqual(
    f.state.releases.map((release) => release.tag_name),
    [result.tag],
  );
  assert.deepEqual(
    f.state.refs.map((ref) => ref.ref),
    [`refs/tags/${result.tag}`],
  );
  assert.deepEqual(
    f.writes().map((call) => call.args.ref ?? call.name),
    [
      `refs/tags/${result.tag}`,
      'createRelease',
      'deleteRelease',
      'tags/rel-20261030234100',
      'deleteRelease',
      'tags/rel-20261030234000',
    ],
  );
});

for (const staleList of ['previous snapshot', 'empty snapshot'])
  test(`publication prunes older releases when the follow-up list is a ${staleList}`, async () => {
    const f = fixture();
    f.state.releases.push(managedRelease('rel-20261030230000', 100));
    const previous = structuredClone(f.state.releases);
    const list = f.api.github.rest.repos.listReleases;
    let reads = 0;
    f.api.github.rest.repos.listReleases = async (args) => {
      const result = await list(args);
      return ++reads === 2
        ? { data: staleList === 'previous snapshot' ? previous : [] }
        : result;
    };
    const result = await publishRelease(f.api);
    assert.equal(result.created, true);
    assert.equal(result.skipped, undefined);
    assert.equal(result.pruned, 1);
    assert.deepEqual(
      f.state.releases.map((release) => release.tag_name),
      [result.tag],
    );
    assert.deepEqual(
      f
        .writes()
        .filter((call) => call.name === 'deleteRelease')
        .map((call) => call.args.release_id),
      [100],
    );
  });

test('release reuse still prunes known older releases when the follow-up list is empty', async () => {
  const f = fixture();
  const tag = 'rel-20261030234512';
  f.state.releases.push(
    managedRelease(tag, 200),
    managedRelease('rel-20261030230000', 100),
  );
  f.state.refs.push({
    ref: `refs/tags/${tag}`,
    object: { type: 'commit', sha: SHA },
  });
  const list = f.api.github.rest.repos.listReleases;
  let reads = 0;
  f.api.github.rest.repos.listReleases = async (args) => {
    const result = await list(args);
    return ++reads === 2 ? { data: [] } : result;
  };
  const result = await publishRelease(f.api);
  assert.equal(result.reused, true);
  assert.equal(result.pruned, 1);
  assert.deepEqual(
    f.state.releases.map((release) => release.id),
    [200],
  );
  assert.deepEqual(
    f.writes().map((call) => call.name),
    ['deleteRelease'],
  );
});

test('a release creation race retains its returned release despite a stale cleanup list', async () => {
  const f = fixture();
  f.state.releaseRace = true;
  f.state.releases.push(managedRelease('rel-20261030230000', 100));
  const previous = structuredClone(f.state.releases);
  const list = f.api.github.rest.repos.listReleases;
  let reads = 0;
  f.api.github.rest.repos.listReleases = async (args) => {
    const result = await list(args);
    return ++reads === 2 ? { data: previous } : result;
  };
  const result = await publishRelease(f.api);
  assert.equal(result.reused, true);
  assert.equal(result.pruned, 1);
  assert.deepEqual(
    f.state.releases.map((release) => release.tag_name),
    [result.tag],
  );
});

test('fresh release metadata overrides known snapshots and preserves releases changed to manual, draft or prerelease', async () => {
  for (const change of [
    { body: 'Manual release' },
    { draft: true },
    { prerelease: true },
  ]) {
    const f = fixture();
    f.state.releases.push(managedRelease('rel-20261030230000', 100));
    const list = f.api.github.rest.repos.listReleases;
    let reads = 0;
    f.api.github.rest.repos.listReleases = async (args) => {
      if (++reads === 2) Object.assign(f.state.releases[0], change);
      return list(args);
    };
    const result = await publishRelease(f.api);
    assert.equal(result.created, true);
    assert.equal(result.pruned, 0);
    assert.equal(f.state.releases.length, 2);
    assert.equal(
      f.writes().filter((call) => call.name === 'deleteRelease').length,
      0,
    );
  }
});

test('a delayed event retains the known newer release when cleanup cannot see it yet', async () => {
  const f = fixture();
  f.state.releases.push(managedRelease('rel-20261031010000', 100));
  const list = f.api.github.rest.repos.listReleases;
  let reads = 0;
  f.api.github.rest.repos.listReleases = async (args) => {
    const result = await list(args);
    return ++reads === 2 ? { data: [] } : result;
  };
  const result = await publishRelease(f.api);
  assert.equal(result.skipped, true);
  assert.equal(result.latestTag, 'rel-20261031010000');
  assert.deepEqual(
    f.state.releases.map((release) => release.id),
    [100],
  );
  assert.equal(
    f.writes().filter((call) => call.name === 'deleteRelease').length,
    0,
  );
});

test('a newer known release deleted between reads cannot cause the last real release to be deleted', async () => {
  const f = fixture();
  const latest = managedRelease('rel-20261031010000', 3);
  const remaining = managedRelease('rel-20261030230000', 2);
  f.state.releases.push(remaining);
  const result = await pruneProductionReleases({
    ...f.api,
    knownReleases: [latest, remaining],
  });
  assert.equal(result.kept.id, remaining.id);
  assert.deepEqual(result.deleted, []);
  assert.deepEqual(
    f.state.releases.map((release) => release.id),
    [2],
  );
  assert.equal(f.writes().length, 0);
});

test('an unavailable keeper lookup fails cleanup before any release deletion', async () => {
  const f = fixture();
  const latest = managedRelease('rel-20261031010000', 3);
  const remaining = managedRelease('rel-20261030230000', 2);
  f.state.releases.push(remaining);
  f.state.failReleaseRead = 503;
  await assert.rejects(
    pruneProductionReleases({
      ...f.api,
      knownReleases: [latest, remaining],
    }),
    /503/,
  );
  assert.equal(f.writes().length, 0);
  assert.equal(f.state.releases.length, 1);
});

test('a missing keeper changed to manual, draft or prerelease stays protected after direct lookup', async () => {
  for (const change of [
    { body: 'Manual release' },
    { draft: true },
    { prerelease: true },
  ]) {
    const f = fixture();
    const latest = managedRelease('rel-20261031010000', 3);
    const remaining = managedRelease('rel-20261030230000', 2);
    f.state.releases.push(remaining, { ...latest, ...change });
    f.api.github.rest.repos.listReleases = async () => ({ data: [remaining] });
    const result = await pruneProductionReleases({
      ...f.api,
      knownReleases: [latest, remaining],
    });
    assert.equal(result.kept.id, remaining.id);
    assert.deepEqual(result.deleted, []);
    assert.equal(f.state.releases.length, 2);
    assert.equal(f.writes().length, 0);
  }
});

test('a changed keeper identity fails cleanup before any deletion', async () => {
  for (const change of [{ id: 999 }, { tag_name: 'rel-20261031020000' }]) {
    const f = fixture();
    const latest = managedRelease('rel-20261031010000', 3);
    const remaining = managedRelease('rel-20261030230000', 2);
    f.state.releases.push(remaining);
    f.api.github.rest.repos.getRelease = async () => ({
      data: { ...latest, ...change },
    });
    await assert.rejects(
      pruneProductionReleases({
        ...f.api,
        knownReleases: [latest, remaining],
      }),
      /identity changed/,
    );
    assert.equal(f.writes().length, 0);
    assert.equal(f.state.releases.length, 1);
  }
});

test('an older known-only release changed to manual is excluded from deletion', async () => {
  const f = fixture();
  const latest = managedRelease('rel-20261031010000', 3);
  const older = managedRelease('rel-20261030230000', 2);
  f.state.releases.push(latest, { ...older, body: 'Manual release' });
  f.api.github.rest.repos.listReleases = async () => ({ data: [latest] });
  const result = await pruneProductionReleases({
    ...f.api,
    knownReleases: [latest, older],
  });
  assert.equal(result.kept.id, latest.id);
  assert.deepEqual(result.deleted, []);
  assert.equal(f.state.releases.length, 2);
  assert.equal(f.writes().length, 0);
});

test('the just-published release remains trusted even if an immediate direct lookup would be missing', async () => {
  const f = fixture();
  f.state.releases.push(managedRelease('rel-20261030230000', 100));
  const previous = structuredClone(f.state.releases);
  const list = f.api.github.rest.repos.listReleases;
  let reads = 0;
  f.api.github.rest.repos.listReleases = async (args) => {
    const result = await list(args);
    return ++reads === 2 ? { data: previous } : result;
  };
  f.state.failReleaseRead = 404;
  const result = await publishRelease(f.api);
  assert.equal(result.created, true);
  assert.equal(result.pruned, 1);
  assert.equal(f.state.releases.length, 1);
  assert.equal(
    f.state.calls.filter((call) => call.name === 'getRelease').length,
    0,
  );
});

test('cleanup preserves drafts, prereleases, manual releases and unrelated tag namespaces', async () => {
  const f = fixture();
  const newest = managedRelease('rel-20261031010000', 100);
  const untouched = [
    { ...managedRelease('rel-20261031020000', 101), draft: true },
    { ...managedRelease('rel-20261031030000', 102), prerelease: true },
    { ...managedRelease('rel-20261031040000', 103), body: 'Manual release' },
    managedRelease('v1.0.0', 104),
  ];
  f.state.releases.push(
    newest,
    managedRelease('rel-20261030230000', 105, 'gitstream'),
    ...untouched,
  );
  const result = await pruneProductionReleases(f.api);
  assert.equal(result.kept.tag, newest.tag_name);
  assert.deepEqual(result.deleted, [{ id: 105, tag: 'rel-20261030230000' }]);
  assert.deepEqual(f.state.releases, [newest, ...untouched]);
});

test('cleanup dry run returns the exact release plan without writes', async () => {
  const f = fixture();
  f.state.releases.push(
    managedRelease('rel-20261031010000', 100),
    managedRelease('rel-20261030230000', 101),
  );
  const result = await pruneProductionReleases({ ...f.api, dryRun: true });
  assert.equal(result.kept.id, 100);
  assert.deepEqual(result.planned, [{ id: 101, tag: 'rel-20261030230000' }]);
  assert.deepEqual(result.deleted, []);
  assert.equal(f.state.releases.length, 2);
  assert.equal(f.writes().length, 0);
});

test('manual dry run does not prune an already published matching release', async () => {
  const f = fixture();
  const tag = 'rel-20261030234512';
  f.state.releases.push(
    managedRelease(tag, 100),
    managedRelease('rel-20261030230000', 101),
  );
  f.state.refs.push({
    ref: `refs/tags/${tag}`,
    object: { type: 'commit', sha: SHA },
  });
  f.context.eventName = 'workflow_dispatch';
  f.context.ref = 'refs/heads/main';
  f.context.payload.inputs = { deployment_id: '42' };
  const result = await publishRelease(f.api);
  assert.equal(result.dryRun, true);
  assert.equal(result.reused, true);
  assert.equal(f.state.releases.length, 2);
  assert.equal(f.writes().length, 0);
});

test('failed notes and publication requests never delete existing releases', async () => {
  for (const failure of ['failNotes', 'failRelease']) {
    const f = fixture();
    f.state.releases.push(
      managedRelease('rel-20261030230000', 100),
      managedRelease('rel-20261030231000', 101),
    );
    f.state[failure] = true;
    await assert.rejects(publishRelease(f.api), /503/);
    assert.deepEqual(
      f.state.releases.map((release) => release.id),
      [100, 101],
    );
    assert.equal(
      f.writes().filter((call) => call.name === 'deleteRelease').length,
      0,
    );
  }
});

test('a retry completes partially failed cleanup without creating another tag or release', async () => {
  const f = fixture();
  f.state.releases.push(
    managedRelease('rel-20261030230000', 100),
    managedRelease('rel-20261030231000', 101),
  );
  f.state.failDeleteId = 100;
  await assert.rejects(publishRelease(f.api), /503/);
  assert.deepEqual(
    f.state.releases.map((release) => release.id),
    [100, 1],
  );
  f.state.failDeleteId = null;
  f.state.calls = [];
  const result = await publishRelease(f.api);
  assert.equal(result.reused, true);
  assert.equal(result.pruned, 1);
  assert.deepEqual(
    f.writes().map((call) => call.name),
    ['deleteRelease'],
  );
  assert.deepEqual(
    f.state.releases.map((release) => release.id),
    [1],
  );
});

test('delayed old production events preserve the newer release without recreating history', async () => {
  const f = fixture();
  const latest = managedRelease('rel-20261031010000', 100);
  f.state.releases.push(latest);
  const first = await publishRelease(f.api);
  assert.equal(first.skipped, true);
  assert.equal(first.latestTag, latest.tag_name);
  assert.deepEqual(f.state.releases, [latest]);
  assert.equal(f.writes().length, 0);
  f.state.calls = [];
  assert.equal((await publishRelease(f.api)).skipped, true);
  assert.equal(f.writes().length, 0);
});

test('cleanup re-lists releases and preserves a newer publication racing the first snapshot', async () => {
  const f = fixture();
  const list = f.api.github.rest.repos.listReleases;
  const latest = managedRelease('rel-20261031010000', 100);
  let reads = 0;
  f.api.github.rest.repos.listReleases = async (args) => {
    if (++reads === 2) f.state.releases.push(latest);
    return list(args);
  };
  const result = await publishRelease(f.api);
  assert.equal(result.skipped, true);
  assert.equal(result.latestTag, latest.tag_name);
  assert.equal(result.url, latest.html_url);
  assert.deepEqual(f.state.releases, [latest]);
  assert.equal(f.state.refs.length, 0);
});

test('cleanup tolerates a release already removed by another request', async () => {
  const f = fixture();
  f.state.releases.push(
    managedRelease('rel-20261031010000', 100),
    managedRelease('rel-20261030230000', 101),
  );
  const remove = f.api.github.rest.repos.deleteRelease;
  f.api.github.rest.repos.deleteRelease = async (args) => {
    await remove(args);
    throw error(404);
  };
  assert.deepEqual((await pruneProductionReleases(f.api)).deleted, [
    { id: 101, tag: 'rel-20261030230000' },
  ]);
  assert.equal(f.state.releases.length, 1);
});

test('cleanup validates all managed release IDs and repository before deleting anything', async () => {
  const f = fixture();
  f.state.releases.push(
    managedRelease('rel-20261031010000', 100),
    managedRelease('rel-20261030230000', 0),
  );
  await assert.rejects(pruneProductionReleases(f.api), /release ID/);
  assert.equal(f.writes().length, 0);
  f.context.repo.owner = 'other';
  await assert.rejects(pruneProductionReleases(f.api), /Unexpected repository/);
  assert.equal(f.writes().length, 0);
});

const tagRef = (tag, sha = OTHER) => ({
  ref: `refs/tags/${tag}`,
  object: { type: 'commit', sha },
});

test('cleanup deletes only the tags of pruned automation releases', async () => {
  const f = fixture();
  const newest = managedRelease('rel-20261031010000', 100);
  const changed = managedRelease('rel-20261030220000', 106);
  const untouched = [
    { ...managedRelease('rel-20261031020000', 101), draft: true },
    { ...managedRelease('rel-20261031030000', 102), prerelease: true },
    { ...managedRelease('rel-20261031040000', 103), body: 'Manual release' },
    managedRelease('v1.0.0', 104),
    { ...changed, body: 'Manual release' },
  ];
  f.state.releases.push(
    newest,
    managedRelease('rel-20261030230000', 105),
    ...untouched,
  );
  const kept = [
    newest.tag_name,
    ...untouched.map((release) => release.tag_name),
    'rel-20261030210000',
    'rel-manual',
  ].map((tag) => tagRef(tag));
  f.state.refs.push(tagRef('rel-20261030230000'), ...kept);
  const list = f.api.github.rest.repos.listReleases;
  f.api.github.rest.repos.listReleases = async (args) => ({
    data: (await list(args)).data.filter((release) => release.id !== 106),
  });
  const result = await pruneProductionReleases({
    ...f.api,
    knownReleases: [changed],
  });
  assert.deepEqual(result.deleted, [{ id: 105, tag: 'rel-20261030230000' }]);
  assert.deepEqual(f.state.releases, [newest, ...untouched]);
  assert.deepEqual(f.state.refs, kept);
  assert.deepEqual(
    f.writes().map((call) => call.name),
    ['deleteRelease', 'deleteRef'],
  );
});

test('a tag deletion failure is reported and a retry continues cleanup without new tags or releases', async () => {
  const f = fixture();
  f.state.releases.push(
    managedRelease('rel-20261030230000', 100),
    managedRelease('rel-20261030231000', 101),
  );
  f.state.refs.push(tagRef('rel-20261030230000'), tagRef('rel-20261030231000'));
  f.state.failDeleteRef = {
    ref: 'tags/rel-20261030231000',
    error: error(503),
  };
  await assert.rejects(publishRelease(f.api), (failure) => {
    assert.match(failure.message, /rel-20261030231000 .* tag was not/);
    assert.equal(failure.cause.status, 503);
    return true;
  });
  assert.deepEqual(
    f.state.releases.map((release) => release.id),
    [100, 1],
  );
  assert.equal(f.state.refs.length, 3);
  f.state.failDeleteRef = null;
  f.state.calls = [];
  const result = await publishRelease(f.api);
  assert.equal(result.reused, true);
  assert.equal(result.pruned, 1);
  assert.deepEqual(
    f.writes().map((call) => call.args.ref ?? call.name),
    ['deleteRelease', 'tags/rel-20261030230000'],
  );
  assert.deepEqual(
    f.state.releases.map((release) => release.id),
    [1],
  );
  // The release of the failed tag is already gone, so its tag stays for the owner.
  assert.deepEqual(
    f.state.refs.map((ref) => ref.ref),
    ['refs/tags/rel-20261030231000', `refs/tags/${result.tag}`],
  );
});

test('cleanup tolerates an already missing tag but reports other tag deletion errors', async () => {
  for (const missing of [
    error(404),
    Object.assign(new Error('Reference does not exist'), { status: 422 }),
  ]) {
    const f = fixture();
    f.state.releases.push(
      managedRelease('rel-20261031010000', 100),
      managedRelease('rel-20261030230000', 101),
    );
    f.state.refs.push(tagRef('rel-20261030230000'));
    f.state.failDeleteRef = { ref: 'tags/rel-20261030230000', error: missing };
    assert.deepEqual((await pruneProductionReleases(f.api)).deleted, [
      { id: 101, tag: 'rel-20261030230000' },
    ]);
    assert.equal(f.state.releases.length, 1);
  }
  const f = fixture();
  f.state.releases.push(
    managedRelease('rel-20261031010000', 100),
    managedRelease('rel-20261030230000', 101),
  );
  f.state.refs.push(tagRef('rel-20261030230000'));
  f.state.failDeleteRef = {
    ref: 'tags/rel-20261030230000',
    error: Object.assign(new Error('Repository rule violations found'), {
      status: 422,
    }),
  };
  await assert.rejects(pruneProductionReleases(f.api), /tag was not/);
});

test('cleanup and manual dry runs delete neither releases nor tags', async () => {
  const f = fixture();
  const tag = 'rel-20261030234512';
  f.state.releases.push(
    managedRelease(tag, 100),
    managedRelease('rel-20261030230000', 101),
  );
  f.state.refs.push(tagRef(tag, SHA), tagRef('rel-20261030230000'));
  const refs = structuredClone(f.state.refs);
  const plan = await pruneProductionReleases({ ...f.api, dryRun: true });
  assert.deepEqual(plan.planned, [{ id: 101, tag: 'rel-20261030230000' }]);
  f.context.eventName = 'workflow_dispatch';
  f.context.payload.inputs = { deployment_id: '42' };
  assert.equal((await publishRelease(f.api)).dryRun, true);
  assert.equal(f.writes().length, 0);
  assert.equal(f.state.releases.length, 2);
  assert.deepEqual(f.state.refs, refs);
});

test('a late older run removes its own release and tag and keeps the newer ones', async () => {
  const f = fixture();
  const own = 'rel-20261030234512';
  const latest = managedRelease('rel-20261031010000', 100);
  f.state.releases.push(latest, managedRelease(own, 101, 'commit-trail', SHA));
  f.state.refs.push(tagRef(latest.tag_name), tagRef(own, SHA));
  const result = await publishRelease(f.api);
  assert.equal(result.skipped, true);
  assert.equal(result.latestTag, latest.tag_name);
  assert.equal(result.pruned, 1);
  assert.deepEqual(f.state.releases, [latest]);
  assert.deepEqual(f.state.refs, [tagRef(latest.tag_name)]);
  assert.deepEqual(
    f.writes().map((call) => call.args.ref ?? call.name),
    ['deleteRelease', `tags/${own}`],
  );
});

test('a release records tag ownership only when this run created the tag', async () => {
  const created = fixture();
  await publishRelease(created.api);
  assert.match(
    created.state.releases[0].body,
    new RegExp(`^<!-- commit-trail-release-tag:${SHA} -->$`, 'm'),
  );

  // A manual tag on the deployed commit is reused but never claimed.
  const reused = fixture();
  reused.state.refs.push(tagRef('rel-20261030120000', SHA));
  const first = await publishRelease(reused.api);
  assert.equal(first.tag, 'rel-20261030120000');
  assert.equal(
    reused.state.calls.some((call) => call.name === 'createRef'),
    false,
  );
  assert.doesNotMatch(
    reused.state.releases[0].body,
    /commit-trail-release-tag/,
  );
  reused.state.releases.push(managedRelease('rel-20261031010000', 100));
  const pruned = await pruneProductionReleases(reused.api);
  assert.deepEqual(pruned.tagsKept, ['rel-20261030120000']);
  assert.deepEqual(reused.state.refs, [tagRef('rel-20261030120000', SHA)]);
  assert.equal(
    reused.state.calls.some((call) => call.name === 'deleteRef'),
    false,
  );
});

test('cleanup preserves tags whose ownership cannot be proven', async () => {
  const cases = {
    'release without an ownership record': {
      release: managedRelease('rel-20261030230000', 101, 'commit-trail', null),
      ref: tagRef('rel-20261030230000'),
    },
    'tag moved to another commit': {
      release: managedRelease('rel-20261030230000', 101),
      ref: tagRef('rel-20261030230000', SHA),
    },
    'tag replaced by an annotated tag': {
      release: managedRelease('rel-20261030230000', 101),
      ref: {
        ref: 'refs/tags/rel-20261030230000',
        object: { type: 'tag', sha: OTHER },
      },
    },
  };
  for (const [name, { release, ref }] of Object.entries(cases)) {
    const f = fixture();
    f.state.releases.push(managedRelease('rel-20261031010000', 100), release);
    f.state.refs.push(ref);
    const result = await pruneProductionReleases(f.api);
    assert.deepEqual(
      result.deleted,
      [{ id: 101, tag: release.tag_name }],
      name,
    );
    assert.deepEqual(result.tagsKept, [release.tag_name], name);
    assert.deepEqual(f.state.refs, [ref], name);
    assert.deepEqual(
      f.writes().map((call) => call.name),
      ['deleteRelease'],
      name,
    );
  }
});

test('a release already removed by someone else leaves its tag alone', async () => {
  const f = fixture();
  f.state.releases.push(
    managedRelease('rel-20261031010000', 100),
    managedRelease('rel-20261030230000', 101),
  );
  f.state.refs.push(tagRef('rel-20261030230000'));
  const remove = f.api.github.rest.repos.deleteRelease;
  f.api.github.rest.repos.deleteRelease = async (args) => {
    f.state.releases = f.state.releases.filter(
      (release) => release.id !== args.release_id,
    );
    return remove(args);
  };
  await pruneProductionReleases(f.api);
  assert.deepEqual(f.state.refs, [tagRef('rel-20261030230000')]);
  assert.equal(
    f.state.calls.some((call) => call.name === 'deleteRef'),
    false,
  );
});

test('an unreadable tag stops cleanup before the release is deleted', async () => {
  const f = fixture();
  f.state.releases.push(
    managedRelease('rel-20261031010000', 100),
    managedRelease('rel-20261030230000', 101),
  );
  f.api.github.rest.git.getRef = async () => {
    throw error(503);
  };
  await assert.rejects(pruneProductionReleases(f.api), /503/);
  assert.equal(f.writes().length, 0);
});

test('the publishing job keeps the contents permission that tag deletion needs', () => {
  for (const file of ['release.yml', 'production-release.yml']) {
    const workflow = readFileSync(
      new URL(`../workflows/${file}`, import.meta.url),
      'utf8',
    );
    assert.match(workflow, /\n  release:\n[\s\S]*?\n      contents: write\n/);
    assert.match(workflow, /\npermissions:\n  contents: read\n/);
  }
});
