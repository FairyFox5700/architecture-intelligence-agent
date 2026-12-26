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
 */
export function analyzeDependencies(
  components: Component[],
  fileGraph: ImportEdge[],
): DependencyAnalysisResult {
  const fileToComponent = new Map<string, string>();
  for (const c of components) {
    for (const f of c.sourceFiles) fileToComponent.set(f, c.id);
  }

  // FR-4.1 — roll up file edges to component edges, de-duplicated, with
  // evidence files preserved per component-pair.
  const edgeEvidence = new Map<string, Set<string>>();
  for (const edge of fileGraph) {
    const fromComp = fileToComponent.get(edge.from);
    const toComp = fileToComponent.get(edge.to);
    if (!fromComp || !toComp || fromComp === toComp) continue;

    const key = `${fromComp}->${toComp}`;
    if (!edgeEvidence.has(key)) edgeEvidence.set(key, new Set());
    edgeEvidence.get(key)!.add(edge.from);
    edgeEvidence.get(key)!.add(edge.to);
  }

  const dependencies: DependencyEdge[] = [...edgeEvidence.entries()].map(([key, files]) => {
    const [from, to] = key.split("->");
    return { from, to, evidenceFiles: [...files].sort() };
  });

  const cycles = detectCycles(components, dependencies);
  const couplingScores = computeCouplingScores(components, dependencies);

  return { dependencies, cycles, couplingScores };
}

/** FR-4.2 — Tarjan's strongly-connected-components algorithm. */
function detectCycles(components: Component[], dependencies: DependencyEdge[]): Cycle[] {
  const adjacency = new Map<string, string[]>();
  for (const c of components) adjacency.set(c.id, []);
  for (const dep of dependencies) adjacency.get(dep.from)?.push(dep.to);

  let index = 0;
  const indices = new Map<string, number>();
  const lowlink = new Map<string, number>();
  const onStack = new Set<string>();
  const stack: string[] = [];
  const sccs: string[][] = [];

  function strongConnect(v: string) {
    indices.set(v, index);
    lowlink.set(v, index);
    index++;
    stack.push(v);
    onStack.add(v);

    for (const w of adjacency.get(v) ?? []) {
      if (!indices.has(w)) {
        strongConnect(w);
        lowlink.set(v, Math.min(lowlink.get(v)!, lowlink.get(w)!));
      } else if (onStack.has(w)) {
        lowlink.set(v, Math.min(lowlink.get(v)!, indices.get(w)!));
      }
    }

    if (lowlink.get(v) === indices.get(v)) {
      const scc: string[] = [];
      let w: string;
      do {
        w = stack.pop()!;
        onStack.delete(w);
        scc.push(w);
      } while (w !== v);
      sccs.push(scc);
    }
  }

  for (const c of components) {
    if (!indices.has(c.id)) strongConnect(c.id);
  }

  const depMap = new Map<string, DependencyEdge>();
  for (const dep of dependencies) depMap.set(`${dep.from}->${dep.to}`, dep);

  return sccs
    .filter((scc) => scc.length > 1)
    .map((scc) => {
      const idSet = new Set(scc);
      const evidenceFiles = new Set<string>();
      for (const dep of dependencies) {
        if (idSet.has(dep.from) && idSet.has(dep.to)) {
          for (const f of dep.evidenceFiles) evidenceFiles.add(f);
        }
      }
      return { componentIds: scc, evidenceFiles: [...evidenceFiles].sort() };
    });
}

/** FR-4.3 — (incoming + outgoing edges) / total components. */
function computeCouplingScores(
  components: Component[],
  dependencies: DependencyEdge[],
): Record<string, number> {
  const scores: Record<string, number> = {};
  const total = components.length || 1;
  for (const c of components) scores[c.id] = 0;
  for (const dep of dependencies) {
    scores[dep.from] = (scores[dep.from] ?? 0) + 1;
    scores[dep.to] = (scores[dep.to] ?? 0) + 1;
  }
  for (const id of Object.keys(scores)) scores[id] = scores[id] / total;
  return scores;
}
