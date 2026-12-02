import { layout, type Branch, type Commit } from '../shared/model';
import { compare, graphPaths, type GraphPaths } from './graphPaths';
import { GRAPH_COLOR_COUNT, NEUTRAL_GRAPH_COLOR } from './graphPalette';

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
  const branchColors = new Map<string, number>();
  // A null owner marks history shared by at least two named first-parent paths.
  const owners = new Map<string, string | null>();
  const addOwner = (sha: string, name: string | null) => {
    const owner = owners.get(sha);
    owners.set(sha, owner === undefined || owner === name ? name : null);
  };
  const repo = repository.toLowerCase();
  for (const branch of branches) {
    branchColors.set(branch.name, paletteColor(`${repo}:${branch.name}`));
    addOwner(branch.commit.sha, branch.name);
  }

  const starts = new Map<string, string>();
  for (const { sha, parents } of ordered) {
    starts.set(paths.nodes.get(sha)!, sha);
    const owner = owners.get(sha);
    if (owner !== undefined && parents[0]) addOwner(parents[0].sha, owner);
  }

  const colorAt = (sha: string) => {
    const owner = owners.get(sha);
    if (owner === null) return NEUTRAL_GRAPH_COLOR;
    if (owner !== undefined) return branchColors.get(owner)!;
    const path = paths.nodes.get(sha) ?? sha;
    return paletteColor(starts.get(path) ?? path);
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
