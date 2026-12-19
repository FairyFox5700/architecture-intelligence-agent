// Mirrors packages/core/src/schemas/architecture.ts (SPEC.md FR-6). Kept as a
// lightweight TS-only duplicate here so the web package has no build-time
// dependency on @aia/core yet; once the monorepo build is wired end-to-end
// (TASKS.md T8.6) this should import the real Zod-inferred types instead.
export type ComponentConfidence = "verified" | "inferred";

export type ComponentType =
  | "application"
  | "service"
  | "database"
  | "cache"
  | "queue"
  | "worker"
  | "external-api"
  | "library";

export interface Component {
  id: string;
  name: string;
  type: ComponentType;
  description: string;
  sourceFiles: string[];
  confidence: ComponentConfidence;
}

export interface DependencyEdge {
  from: string;
  to: string;
  evidenceFiles: string[];
}

export type RiskSeverity = "high" | "medium" | "low";

export interface RiskFinding {
  id: string;
  severity: RiskSeverity;
  title: string;
  description: string;
  evidence: { file: string; line?: number }[];
  confidence: ComponentConfidence;
}

export interface ArchitectureAnalysis {
  repository: { url: string; branch: string; commitSha: string };
  components: Component[];
  dependencies: DependencyEdge[];
  risks: RiskFinding[];
  stats: { componentCount: number; dependencyCount: number; riskCount: number };
}

export interface ChatAnswer {
  answer: string;
  citations: { file: string }[];
}
