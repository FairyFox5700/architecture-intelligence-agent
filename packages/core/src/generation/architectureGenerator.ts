// SPEC.md FR-6 Output Schema. TASKS.md T5.1 — pure assembly + Zod validation;
// throws a typed error rather than emitting invalid data.
import { ArchitectureAnalysis, type Component, type DependencyEdge, type RiskFinding } from "../schemas/architecture.js";

export class InvalidArchitectureAnalysisError extends Error {
  constructor(public readonly cause: unknown) {
    super(`Assembled ArchitectureAnalysis failed schema validation: ${String(cause)}`);
    this.name = "InvalidArchitectureAnalysisError";
  }
}

export interface AssembleInput {
  repository: { url: string; branch: string; commitSha: string };
  components: Component[];
  dependencies: DependencyEdge[];
  risks: RiskFinding[];
}

/** FR-6.1 — the only object the frontend consumes (FR-6.2). */
export function assembleArchitectureAnalysis(input: AssembleInput): ArchitectureAnalysis {
  const candidate = {
    repository: input.repository,
    components: input.components,
    dependencies: input.dependencies,
    risks: input.risks,
    stats: {
      componentCount: input.components.length,
      dependencyCount: input.dependencies.length,
      riskCount: input.risks.length,
    },
  };

  const result = ArchitectureAnalysis.safeParse(candidate);
  if (!result.success) throw new InvalidArchitectureAnalysisError(result.error);
  return result.data;
}
