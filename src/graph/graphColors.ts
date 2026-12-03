import { priorityBranchNames } from '../repository/recommendations';
import { layout, type Branch, type Commit } from '../shared/model';
import { compare, graphPaths, type GraphPaths } from './graphPaths';
import { GRAPH_COLOR_COUNT } from './graphPalette';

export type GraphColors = {
  nodes: Map<string, number>;
  branches: Map<string, number>;
  edges: Map<string, number>;
  paths: GraphPaths;
};

function paletteColor(key: string) {
  let hash = 2166136261;
  for (let index = 0; index < key.length; index++)
    hash = Math.imul(hash ^ key.charCodeAt(index), 16777619);
  return (hash >>> 0) % GRAPH_COLOR_COUNT;
}

function branchColor(name: string, repo: string, defaultBranch?: string) {
  if (name === 'main') return 0;
  if (name === 'master') return 1;
  if (defaultBranch && name === defaultBranch) return 2;
  return paletteColor(`${repo}:${name}`);
}

export function graphColors(
  commits: Commit[],
  branches: Branch[],
  base: string,
  baseHead = branches.find((ref) => ref.name === base)?.commit.sha,
  defaultBranch?: string,
  repository = '',
): GraphColors {
  const { ordered } = layout(
    [...commits].sort((a, b) => compare(a.sha, b.sha)),
    new Map(),
    baseHead,
  );
  const paths = graphPaths(ordered, branches, baseHead, defaultBranch);
  // Keep the color owner's precedence independent of the selected view.
  const priorities = priorityBranchNames(branches, defaultBranch ?? '');
  const ranks = new Map(priorities.map((name, index) => [name, index]));
  const [primary, secondary] = priorities;
  const colorHead = branches.find(({ name }) => name === primary)?.commit.sha;
  const colorPaths =
    colorHead === baseHead && secondary === defaultBranch
      ? paths
      : graphPaths(ordered, branches, colorHead, secondary);

  const repo = repository.toLowerCase();
  const branchColors = new Map(
    branches.map(({ name }) => [name, branchColor(name, repo, defaultBranch)]),
  );
  const priority = new Map(
    [...colorPaths.heads.keys()].map((sha, index) => [sha, index]),
  );
  const refs = [...branches].sort(
    (a, b) =>
      (ranks.get(a.name) ?? ranks.size) - (ranks.get(b.name) ?? ranks.size) ||
      (priority.get(a.commit.sha) ?? priority.size) -
        (priority.get(b.commit.sha) ?? priority.size) ||
      compare(a.name, b.name),
  );
  const firstParents = new Map(
    ordered.map(({ sha, parents }) => [sha, parents[0]?.sha]),
  );
  const namedColors = new Map<string, number>();
  for (const { name, commit } of refs) {
    let sha: string | undefined = commit.sha;
    while (sha && !namedColors.has(sha)) {
      namedColors.set(sha, branchColors.get(name)!);
      sha = firstParents.get(sha);
    }
  }

  const starts = new Map<string, string>();
  for (const { sha } of ordered) starts.set(colorPaths.nodes.get(sha)!, sha);

  const colorAt = (sha: string) => {
    const path = colorPaths.nodes.get(sha) ?? sha;
    return namedColors.get(sha) ?? paletteColor(starts.get(path) ?? path);
  };
  const nodes = new Map(
    [...paths.nodes.keys()].map((sha) => [sha, colorAt(sha)]),
  );
  const edges = new Map<string, number>();
  for (const { sha, parents } of ordered) {
    const color = nodes.get(sha)!;
    for (const [index, parent] of parents.entries()) {
      edges.set(
        `${sha}:${parent.sha}`,
        index === 0 ? color : colorAt(parent.sha),
      );
    }
  }
  return { nodes, edges, branches: branchColors, paths };
}
