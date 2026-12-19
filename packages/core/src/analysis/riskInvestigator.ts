// SPEC.md FR-5 Risk Detection. Deterministic checks FR-5.1–5.4 run with zero
// LLM calls (TASKS.md T3.4); FR-5.5 (LLM-assisted layering/duplication
// heuristics) is TASKS.md Phase 6 and must only cite evidence already present
// in the component/dependency graph passed to it.
import type { Component, DependencyEdge, RiskFinding } from "../schemas/architecture.js";
import type { Cycle } from "./dependencyAnalyzer.js";

export interface DeterministicRiskInputs {
  components: Component[];
  dependencies: DependencyEdge[];
  cycles: Cycle[];
  couplingScores: Record<string, number>;
  couplingThreshold?: number; // default 0.3, see FR-5.2
  spofIncomingThreshold?: number; // default 3, see FR-5.3
}

/** FR-5.1–5.4 — pure functions, no LLM. TASKS.md T3.4. */
export function detectDeterministicRisks(_inputs: DeterministicRiskInputs): RiskFinding[] {
  throw new Error("detectDeterministicRisks not implemented yet (see TASKS.md Phase 3)");
}
