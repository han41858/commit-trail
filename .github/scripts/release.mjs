import { readFileSync } from 'node:fs';

const REPOSITORY = 'han41858/commit-trail';
const VERCEL_BOT_ID = 35613825;
const TAG = /^rel-\d{14}$/;
const SHA = /^[a-f0-9]{40}$/;
const productionRelease = (release) =>
  !release.draft &&
  !release.prerelease &&
  TAG.test(release.tag_name) &&
  /^<!-- (?:commit-trail|gitstream)-production-release:[a-f0-9]{40} -->/m.test(
    release.body || '',
  );
// When the deployment behind a release succeeded, in release tag form. A tag
// name can sit seconds later than that after a collision, so the time written
// into the body wins; releases without it fall back to their tag.
const deployedAt = (release) => {
  const time =
    /^- Successful deployment: (\d{4})-(\d\d)-(\d\d) (\d\d):(\d\d):(\d\d) \(Asia\/Seoul\)$/m.exec(
      release.body || '',
    );
  return time ? `rel-${time.slice(1).join('')}` : release.tag_name;
};
const params = (context) => ({
  owner: context.repo.owner,
  repo: context.repo.repo,
});
const vercelBot = (user) =>
  user?.id === VERCEL_BOT_ID &&
  user.login === 'vercel[bot]' &&
  user.type === 'Bot';

// The deployment-service identifiers are set only in release.config.json next to
// this script, so the workflow run always reads them from the same protected
// commit as the code. A missing value is an error, never a default.
function readSettings() {
  return JSON.parse(
    readFileSync(new URL('./release.config.json', import.meta.url), 'utf8'),
  );
}

export function serviceConfig(settings) {
  const read = (name) => {
    const value =
      typeof settings?.[name] === 'string' ? settings[name].trim() : '';
    if (!value) throw new Error(`Missing release configuration: ${name}.`);
    return value;
  };
  const slug = (name) => {
    const value = read(name);
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value))
      throw new Error(`Invalid release configuration: ${name}.`);
    return value;
  };
  const team = slug('VERCEL_TEAM');
  const project = slug('VERCEL_PROJECT');
  const address = read('PRODUCTION_URL');
  const production = URL.canParse(address) ? new URL(address) : null;
  if (
    !production ||
    production.protocol !== 'https:' ||
    production.port ||
    production.username ||
    production.password ||
    production.pathname !== '/' ||
    production.search ||
    production.hash
  )
    throw new Error('Invalid release configuration: PRODUCTION_URL.');
  return {
    team,
    project,
    productionUrl: production.href,
    productionHost: production.hostname,
    deploymentHost: new RegExp(`^${project}-[a-z0-9]+-${team}\\.vercel\\.app$`),
  };
}

export function releaseTag(timestamp) {
  const date = new Date(timestamp);
  if (!Number.isFinite(date.getTime()))
    throw new Error('Invalid deployment success timestamp.');
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Seoul',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  return (
    'rel-' +
    ['year', 'month', 'day', 'hour', 'minute', 'second']
      .map((type) => parts.find((part) => part.type === type).value)
      .join('')
  );
}

function dashboardUrl(status, config) {
  for (const value of [status.log_url, status.target_url]) {
    try {
      const url = new URL(value);
      const path = url.pathname.split('/').filter(Boolean);
      if (
        url.protocol === 'https:' &&
        url.hostname === 'vercel.com' &&
        !url.port &&
        !url.username &&
        !url.password &&
        path.length === 3 &&
        path[0] === config.team &&
        path[1] === config.project &&
        /^(?:dpl_)?[A-Za-z0-9]+$/.test(path[2])
      )
        return url.href;
    } catch {
      /* Try the other GitHub status link. */
    }
  }
  return null;
}

function deploymentUrl(value, config) {
  const url = new URL(value);
  if (
    url.protocol !== 'https:' ||
    url.port ||
    url.username ||
    url.password ||
    !(
      url.hostname === config.productionHost ||
      config.deploymentHost.test(url.hostname)
    )
  ) {
    throw new Error('Unexpected deployment URL.');
  }
  return url.href;
}

export async function inspectDeployment({
  github,
  context,
  core,
  settings = readSettings(),
}) {
  if (`${context.repo.owner}/${context.repo.repo}` !== REPOSITORY)
    throw new Error('Unexpected repository.');
  const config = serviceConfig(settings);
  const manual = context.eventName === 'workflow_dispatch';
  if (!manual && context.eventName !== 'deployment_status')
    throw new Error('Unexpected workflow event.');
  if (
    manual &&
    context.ref !== `refs/heads/${context.payload.repository.default_branch}`
  ) {
    throw new Error('Manual recovery must use the protected default branch.');
  }
  if (
    !manual &&
    (context.payload.deployment_status?.state !== 'success' ||
      !vercelBot(context.payload.sender))
  ) {
    return { eligible: false, reason: 'Not a Vercel success event.' };
  }
  const id = manual
    ? String(context.payload.inputs?.deployment_id || '')
    : String(context.payload.deployment?.id || '');
  if (!/^[1-9]\d*$/.test(id) || !Number.isSafeInteger(Number(id)))
    throw new Error('Invalid GitHub deployment ID.');
  const scope = { ...params(context), deployment_id: Number(id) };
  const { data: deployment } = await github.rest.repos.getDeployment(scope);
  if (!vercelBot(deployment.creator))
    throw new Error('Deployment was not created by Vercel.');
  // Vercel can label a deployment Production while leaving GitHub's optional
  // production_environment flag false. Verify its label, bot, project and SHA.
  if (
    deployment.environment?.toLowerCase() !== 'production' ||
    deployment.transient_environment
  ) {
    core?.info('Preview or non-production deployment: no release.');
    return { eligible: false, reason: 'Not a Production deployment.' };
  }
  if (
    !SHA.test(deployment.sha) ||
    !['main', 'refs/heads/main', deployment.sha].includes(deployment.ref)
  ) {
    throw new Error('Production deployment does not identify a main commit.');
  }
  let status;
  if (manual) {
    const { data } = await github.rest.repos.listDeploymentStatuses({
      ...scope,
      per_page: 100,
    });
    if (!data.length || !['success', 'inactive'].includes(data[0].state)) {
      return {
        eligible: false,
        reason: 'Deployment is not successfully completed.',
      };
    }
    status = data.find(
      (item) => item.state === 'success' && vercelBot(item.creator),
    );
    if (!status)
      return { eligible: false, reason: 'No Vercel success status.' };
  } else {
    const statusId = context.payload.deployment_status?.id;
    if (!Number.isSafeInteger(statusId) || statusId < 1)
      throw new Error('Invalid deployment status ID.');
    ({ data: status } = await github.rest.repos.getDeploymentStatus({
      ...scope,
      status_id: statusId,
    }));
  }
  if (status.state !== 'success' || !vercelBot(status.creator))
    throw new Error('Deployment success was not confirmed by Vercel.');
  let dashboard = dashboardUrl(status, config);
  if (!dashboard) {
    // Vercel's deployment status links point to the deployment itself. The
    // authenticated commit status supplies the team/project dashboard link.
    const commitStatuses = await github.paginate(
      github.rest.repos.listCommitStatusesForRef,
      {
        ...params(context),
        ref: deployment.sha,
        per_page: 100,
      },
    );
    for (const commitStatus of commitStatuses) {
      if (
        commitStatus.state === 'success' &&
        commitStatus.context === 'Vercel' &&
        vercelBot(commitStatus.creator)
      ) {
        dashboard = dashboardUrl(commitStatus, config);
        if (dashboard) break;
      }
    }
  }
  if (!dashboard)
    throw new Error(
      'Deployment status does not identify the expected Vercel team and project.',
    );
  const url = deploymentUrl(status.environment_url, config);
  releaseTag(status.created_at);
  const { data: comparison } = await github.rest.repos.compareCommits({
    ...params(context),
    base: deployment.sha,
    head: 'main',
  });
  if (!['identical', 'ahead'].includes(comparison.status))
    throw new Error('Deployed commit is not on main.');
  return {
    eligible: true,
    sha: deployment.sha,
    deploymentId: deployment.id,
    successAt: status.created_at,
    deploymentUrl: url,
    dashboardUrl: dashboard,
    productionUrl: config.productionUrl,
  };
}

async function commitForRef(github, scope, ref) {
  let object = ref.object;
  const seen = new Set();
  while (object.type === 'tag') {
    if (seen.has(object.sha) || seen.size >= 8)
      throw new Error('Invalid annotated tag chain.');
    seen.add(object.sha);
    ({
      data: { object },
    } = await github.rest.git.getTag({ ...scope, tag_sha: object.sha }));
  }
  return object.type === 'commit' ? object.sha : null;
}

export async function pruneProductionReleases({
  github,
  context,
  dryRun = false,
  knownReleases = [],
  publishedRelease,
}) {
  if (`${context.repo.owner}/${context.repo.repo}` !== REPOSITORY)
    throw new Error('Unexpected repository.');
  const scope = params(context);
  const releases = await github.paginate(github.rest.repos.listReleases, {
    ...scope,
    per_page: 100,
  });
  // GitHub's list can lag behind publication. Preserve both the earlier
  // catalog and the release returned by the write; fresh metadata wins by ID.
  const catalog = new Map(
    [
      ...knownReleases,
      ...(publishedRelease ? [publishedRelease] : []),
      ...releases,
    ].map((release) => [release.id, release]),
  );
  const managed = [...catalog.values()]
    .filter(productionRelease)
    .sort((a, b) =>
      a.tag_name < b.tag_name ? 1 : a.tag_name > b.tag_name ? -1 : 0,
    );
  for (const release of managed) {
    if (!Number.isSafeInteger(release.id) || release.id < 1)
      throw new Error('Invalid production release ID.');
  }
  const listed = new Set(releases.map((release) => release.id));
  const verified = [];
  for (const candidate of managed) {
    if (listed.has(candidate.id) || candidate.id === publishedRelease?.id) {
      verified.push(candidate);
      continue;
    }
    // An older snapshot alone cannot prove a release still exists. Do not
    // probe a just-published release: that read can lag behind the write too.
    try {
      const { data: current } = await github.rest.repos.getRelease({
        ...scope,
        release_id: candidate.id,
      });
      if (
        current.id !== candidate.id ||
        current.tag_name !== candidate.tag_name
      )
        throw new Error('Production release identity changed during cleanup.');
      if (productionRelease(current)) verified.push(current);
    } catch (error) {
      if (error.status !== 404) throw error;
    }
  }
  const [latest, ...older] = verified;
  const describe = (release) => ({ id: release.id, tag: release.tag_name });
  const kept = latest ? { ...describe(latest), url: latest.html_url } : null;
  if (dryRun)
    return { dryRun: true, kept, planned: older.map(describe), deleted: [] };
  const deleted = [];
  for (const release of older) {
    // Only the release goes. Its Git tag stays as the record of which commit
    // was deployed when.
    try {
      await github.rest.repos.deleteRelease({
        ...scope,
        release_id: release.id,
      });
    } catch (error) {
      if (error.status !== 404) throw error;
    }
    deleted.push(describe(release));
  }
  return { kept, deleted };
}

export async function publishRelease({
  github,
  context,
  core,
  settings = readSettings(),
}) {
  const deployment = await inspectDeployment({
    github,
    context,
    core,
    settings,
  });
  if (!deployment.eligible) return deployment;
  const scope = params(context),
    sha = deployment.sha;
  const dryRun =
    context.eventName === 'workflow_dispatch' &&
    String(context.payload.inputs?.dry_run ?? 'true') !== 'false';
  const releases = await github.paginate(github.rest.repos.listReleases, {
    ...scope,
    per_page: 100,
  });
  const complete = async (result, publishedRelease) => {
    if (dryRun) return { ...result, dryRun: true };
    // Re-list after publication so a retry also finishes interrupted cleanup.
    const retention = await pruneProductionReleases({
      github,
      context,
      knownReleases: releases,
      publishedRelease,
    });
    if (retention.kept && retention.kept.tag > result.tag)
      return {
        skipped: true,
        reason: 'A newer production release is retained.',
        tag: result.tag,
        sha,
        latestTag: retention.kept.tag,
        url: retention.kept.url,
        pruned: retention.deleted.length,
      };
    return { ...result, pruned: retention.deleted.length };
  };
  const refs = await github.paginate(github.rest.git.listMatchingRefs, {
    ...scope,
    ref: 'tags/rel-',
  });
  const matching = [];
  for (const ref of refs.filter((ref) =>
    TAG.test(ref.ref.slice('refs/tags/'.length)),
  )) {
    if ((await commitForRef(github, scope, ref)) === sha)
      matching.push(ref.ref.slice('refs/tags/'.length));
  }
  matching.sort();
  for (const tag of matching) {
    const existing = releases.find((release) => release.tag_name === tag);
    if (existing) {
      if (existing.draft || existing.prerelease)
        throw new Error('Matching tag is reserved by a draft or prerelease.');
      return complete(
        { reused: true, tag, sha, url: existing.html_url },
        existing,
      );
    }
  }
  const latestProduction = releases
    .filter(productionRelease)
    .sort((a, b) => (a.tag_name < b.tag_name ? -1 : 1))
    .at(-1);
  const latestProductionTag = latestProduction?.tag_name;
  // Whether an event is delayed depends on when the two deployments succeeded,
  // not on tag names: a preserved tag can belong to an earlier deployment of
  // this commit, and a tag collision can push a name past its deployment.
  const delayed =
    latestProduction !== undefined &&
    releaseTag(deployment.successAt) < deployedAt(latestProduction);
  let tag = delayed
    ? matching[0]
    : matching.find(
        (name) => !latestProductionTag || name > latestProductionTag,
      );
  if (!tag) {
    // Start after the retained tag so the collision search can use all 60
    // attempts even when earlier publications pushed the tag far forward.
    const successTime = Date.parse(deployment.successAt);
    const latestTagTime = Date.parse(
      latestProductionTag?.replace(
        /^rel-(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})$/,
        '$1-$2-$3T$4:$5:$6+09:00',
      ),
    );
    const start =
      !delayed && Number.isFinite(latestTagTime)
        ? Math.max(successTime, latestTagTime + 1000)
        : successTime;
    for (let offset = 0; offset < 60; offset++) {
      const candidate = releaseTag(new Date(start + offset * 1000));
      const occupied = refs.find((ref) => ref.ref === `refs/tags/${candidate}`);
      if (occupied) continue;
      // Retention orders releases by tag, so the newest deployment needs the
      // newest tag even when the previous tag was pushed past its own time.
      if (!delayed && latestProductionTag && candidate <= latestProductionTag)
        continue;
      // A delayed event gets no release, so it creates no tag either.
      if (dryRun || delayed) {
        tag = candidate;
        break;
      }
      try {
        await github.rest.git.createRef({
          ...scope,
          ref: `refs/tags/${candidate}`,
          sha,
        });
        tag = candidate;
        break;
      } catch (error) {
        if (error.status !== 422) throw error;
        let ref;
        try {
          ({ data: ref } = await github.rest.git.getRef({
            ...scope,
            ref: `tags/${candidate}`,
          }));
        } catch {
          throw error;
        }
        if ((await commitForRef(github, scope, ref)) === sha) {
          tag = candidate;
          break;
        }
      }
    }
  }
  if (!tag)
    throw new Error('No free release timestamp; existing tags were preserved.');
  if (dryRun)
    return { dryRun: true, tag, sha, deploymentId: deployment.deploymentId };
  if (delayed)
    return complete({
      skipped: true,
      tag,
      sha,
      latestTag: latestProductionTag,
    });
  const { data: notes } = await github.rest.repos.generateReleaseNotes({
    ...scope,
    tag_name: tag,
    target_commitish: sha,
  });
  const body = [
    `<!-- commit-trail-production-release:${sha} -->`,
    `<!-- commit-trail-deployment:${deployment.deploymentId} -->`,
    '## Production deployment',
    `- Commit: [\`${sha.slice(0, 7)}\`](https://github.com/${REPOSITORY}/commit/${sha})`,
    `- Production: ${deployment.productionUrl}`,
    `- Deployment: ${deployment.deploymentUrl}`,
    `- Build logs: ${deployment.dashboardUrl}`,
    `- Successful deployment: ${new Date(deployment.successAt).toLocaleString('sv-SE', { timeZone: 'Asia/Seoul', hour12: false })} (Asia/Seoul)`,
    '',
    notes.body,
  ].join('\n');
  const latestTag = releases
    .filter(
      (release) =>
        !release.draft && !release.prerelease && TAG.test(release.tag_name),
    )
    .map((release) => release.tag_name)
    .sort()
    .at(-1);
  let result, publishedRelease;
  try {
    const { data: release } = await github.rest.repos.createRelease({
      ...scope,
      tag_name: tag,
      target_commitish: sha,
      name: tag,
      body,
      draft: false,
      prerelease: false,
      make_latest: !latestTag || tag > latestTag ? 'true' : 'false',
    });
    result = { created: true, tag, sha, url: release.html_url };
    publishedRelease = release;
  } catch (error) {
    if (error.status !== 422) throw error;
    const { data: existing } = await github.rest.repos.getReleaseByTag({
      ...scope,
      tag,
    });
    const { data: ref } = await github.rest.git.getRef({
      ...scope,
      ref: `tags/${tag}`,
    });
    if (
      existing.draft ||
      existing.prerelease ||
      (await commitForRef(github, scope, ref)) !== sha
    )
      throw error;
    result = { reused: true, tag, sha, url: existing.html_url };
    publishedRelease = existing;
  }
  return complete(result, publishedRelease);
}
