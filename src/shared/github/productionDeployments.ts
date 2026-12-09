import type { DebugCycle } from '../debug/debug';
import type { GitHubReader } from './GitHubReader';

type Deployment = {
  id: number;
  sha: string;
  environment: string;
  transient_environment?: boolean;
};
type DeploymentStatus = {
  state: string;
  environment: string;
  created_at: string;
};

export type ProductionDeployment = {
  id: number;
  sha: string;
  succeededAt: string;
};

export async function productionDeploymentPage(
  repo: string,
  page: number,
  reader: GitHubReader,
  cycle?: DebugCycle,
) {
  const path = `/repos/${repo}/deployments`;
  const result = await reader.get<Deployment[]>(
    `${path}?environment=production&per_page=10&page=${page}`,
    false,
    cycle,
  );
  if (!Array.isArray(result.data))
    throw new Error('Deployment history is unavailable.');
  const statuses = await Promise.all(
    result.data
      .filter(
        (deployment) =>
          deployment.environment === 'production' &&
          !deployment.transient_environment,
      )
      .map(async ({ id, sha }) => {
        const { data } = await reader.get<DeploymentStatus[]>(
          `${path}/${id}/statuses?per_page=1`,
          false,
          cycle,
        );
        if (!Array.isArray(data))
          throw new Error('Deployment status is unavailable.');
        const latest = data[0];
        return latest?.state === 'success' &&
          latest.environment === 'production'
          ? { id, sha, succeededAt: latest.created_at }
          : null;
      }),
  );
  return {
    deployments: statuses.filter((deployment) => deployment !== null),
    next: result.next,
  };
}
