// SPEC.md FR-4 Dependency Analysis (deterministic graph algorithms over the
// file-level import graph). TASKS.md T3.1–T3.3.
import type { ImportEdge } from "./codeStructureAnalyzer.js";
import type { Component, DependencyEdge } from "../schemas/architecture.js";

export interface Cycle {
  componentIds: string[];
  evidenceFiles: string[];
}

export interface DependencyAnalysisResult {
  dependencies: DependencyEdge[];
  cycles: Cycle[];
  couplingScores: Record<string, number>; // componentId -> score (FR-4.3)
}

/**
 * Rolls a file-level import graph up to a component-level dependency graph
 * (FR-4.1), then detects cycles via Tarjan's SCC (FR-4.2) and computes a
 * coupling score per component (FR-4.3).
 *
 * TASKS.md T3.1–T3.3 — algorithm implementation pending; signature is the
 * stable contract the "dependencyAnalyzer" LangGraph node (PLAN.md §3.4) uses.
 */
export function analyzeDependencies(
  _components: Component[],
  _fileGraph: ImportEdge[],
): DependencyAnalysisResult {
  throw new Error("analyzeDependencies not implemented yet (see TASKS.md Phase 3)");
}
