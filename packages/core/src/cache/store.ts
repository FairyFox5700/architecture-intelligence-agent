// Pluggable cache (SPEC.md NFR-2). Keyed by sha256(repoUrl + branch + commitSha).
// Filesystem implementation for Milestone 1 — see TASKS.md T5.2.
export interface CacheStore {
  get<T>(key: string): Promise<T | undefined>;
  set<T>(key: string, value: T): Promise<void>;
}

export function cacheKey(repoUrl: string, branch: string, commitSha: string): string {
  // Node's crypto is used in the real implementation (T5.2); kept as a plain
  // placeholder here to avoid pulling in node:crypto before the task is scoped.
  return `${repoUrl}::${branch}::${commitSha}`;
}
