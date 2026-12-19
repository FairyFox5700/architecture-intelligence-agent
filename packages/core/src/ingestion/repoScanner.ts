// SPEC.md FR-1 Repository Ingestion. Implementation lives in TASKS.md Phase 1
// (T1.1–T1.4). This file defines the stable interface the LangGraph
// "repoScanner" node (PLAN.md §3.1) depends on.
export interface FileMeta {
  path: string;
  role: "source" | "config" | "infra" | "test" | "other";
  sizeBytes: number;
}

export interface RepoScanResult {
  files: FileMeta[];
  entryPoints: string[];
  languages: Record<string, number>;
  commitSha: string;
  branch: string;
}

export interface RepoScanner {
  scan(repoUrl: string, branch?: string): Promise<RepoScanResult>;
}

/** TASKS.md T1.1–T1.4 — not yet implemented. */
export class NotImplementedRepoScanner implements RepoScanner {
  async scan(): Promise<RepoScanResult> {
    throw new Error("RepoScanner not implemented yet (see TASKS.md Phase 1)");
  }
}
