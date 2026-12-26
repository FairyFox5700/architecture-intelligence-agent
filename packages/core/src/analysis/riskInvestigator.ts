// SPEC.md FR-5 Risk Detection. Deterministic checks FR-5.1–5.4 run with zero
// LLM calls (TASKS.md T3.4); FR-5.5 (LLM-assisted layering/duplication
// heuristics) is TASKS.md Phase 6 and must only cite evidence already present
// in the component/dependency graph passed to it.
import type { Component, DependencyEdge, RiskFinding } from "../schemas/architecture.js";
import type { Cycle } from "./dependencyAnalyzer.js";
import type { IntegrationHit } from "./codeStructureAnalyzer.js";

export interface DeterministicRiskInputs {
  components: Component[];
  dependencies: DependencyEdge[];
  cycles: Cycle[];
  couplingScores: Record<string, number>;
  integrations?: IntegrationHit[]; // needed for FR-5.4
  couplingThreshold?: number; // default 0.3, see FR-5.2
  spofIncomingThreshold?: number; // default 3, see FR-5.3
}

const DATA_TYPES: Component["type"][] = ["database", "cache", "queue"];

/** FR-5.1–5.4 — pure functions, no LLM. TASKS.md T3.4. */
export function detectDeterministicRisks(inputs: DeterministicRiskInputs): RiskFinding[] {
  const risks: RiskFinding[] = [];

  // FR-5.1 — circular dependency, severity high.
  inputs.cycles.forEach((cycle, i) => {
    risks.push({
      id: `risk-cycle-${i}`,
      severity: "high",
      title: `Circular dependency between ${cycle.componentIds.join(", ")}`,
      description: `Components ${cycle.componentIds.join(" -> ")} form a circular dependency.`,
      evidence: cycle.evidenceFiles.map((file) => ({ file })),
      confidence: "verified",
    });
  });

  // FR-5.2 — high coupling, severity medium.
  const threshold = inputs.couplingThreshold ?? 0.3;
  for (const component of inputs.components) {
    const score = inputs.couplingScores[component.id] ?? 0;
    if (score > threshold) {
      risks.push({
        id: `risk-coupling-${component.id}`,
        severity: "medium",
        title: `High coupling on ${component.name}`,
        description: `${component.name} has a coupling score of ${score.toFixed(2)}, above the ${threshold} threshold.`,
        evidence: component.sourceFiles.map((file) => ({ file })),
        confidence: "verified",
      });
    }
  }

  // FR-5.3 — single point of failure, severity high.
  const spofThreshold = inputs.spofIncomingThreshold ?? 3;
  const incomingByComponent = new Map<string, Set<string>>();
  for (const dep of inputs.dependencies) {
    if (!incomingByComponent.has(dep.to)) incomingByComponent.set(dep.to, new Set());
    incomingByComponent.get(dep.to)!.add(dep.from);
  }
  const countByType = new Map<string, number>();
  for (const c of inputs.components) {
    if (DATA_TYPES.includes(c.type)) countByType.set(c.type, (countByType.get(c.type) ?? 0) + 1);
  }
  for (const component of inputs.components) {
    if (!DATA_TYPES.includes(component.type)) continue;
    const incoming = incomingByComponent.get(component.id) ?? new Set();
    const hasRedundancy = (countByType.get(component.type) ?? 0) > 1;
    if (incoming.size >= spofThreshold && !hasRedundancy) {
      const evidenceFiles = inputs.dependencies
        .filter((d) => d.to === component.id)
        .flatMap((d) => d.evidenceFiles);
      risks.push({
        id: `risk-spof-${component.id}`,
        severity: "high",
        title: `${component.name} is a single point of failure`,
        description: `${component.name} (${component.type}) receives traffic from ${incoming.size} components with no redundant ${component.type} component.`,
        evidence: [...new Set(evidenceFiles)].map((file) => ({ file })),
        confidence: "verified",
      });
    }
  }

  // FR-5.4 — direct multi-module DB access, severity medium.
  const fileToComponent = new Map<string, string>();
  for (const c of inputs.components) for (const f of c.sourceFiles) fileToComponent.set(f, c.id);

  const dbIntegrations = (inputs.integrations ?? []).filter((i) => i.kind === "database");
  const componentsByPackage = new Map<string, Set<string>>();
  const filesByPackage = new Map<string, Set<string>>();
  for (const hit of dbIntegrations) {
    const compId = fileToComponent.get(hit.file);
    if (!compId) continue;
    if (!componentsByPackage.has(hit.package)) componentsByPackage.set(hit.package, new Set());
    componentsByPackage.get(hit.package)!.add(compId);
    if (!filesByPackage.has(hit.package)) filesByPackage.set(hit.package, new Set());
    filesByPackage.get(hit.package)!.add(hit.file);
  }
  for (const [pkg, compIds] of componentsByPackage) {
    if (compIds.size >= 2) {
      risks.push({
        id: `risk-multimodule-db-${pkg}`,
        severity: "medium",
        title: `Multiple modules access "${pkg}" directly`,
        description: `${compIds.size} components (${[...compIds].join(", ")}) import "${pkg}" directly instead of going through a single data-access component.`,
        evidence: [...(filesByPackage.get(pkg) ?? [])].map((file) => ({ file })),
        confidence: "verified",
      });
    }
  }

  return risks;
}
