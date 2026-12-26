// TASKS.md T3.4 acceptance tests — one fixture per risk type, no false
// positives on a clean fixture.
import { describe, it, expect } from "vitest";
import { detectDeterministicRisks } from "./riskInvestigator.js";
import type { Component, DependencyEdge } from "../schemas/architecture.js";
import type { Cycle } from "./dependencyAnalyzer.js";
import type { IntegrationHit } from "./codeStructureAnalyzer.js";

function component(id: string, files: string[], overrides: Partial<Component> = {}): Component {
  return {
    id,
    name: id,
    type: "service",
    description: id,
    sourceFiles: files,
    confidence: "verified",
    ...overrides,
  };
}

describe("detectDeterministicRisks — FR-5.1 circular dependency", () => {
  it("flags exactly one high-severity cycle risk", () => {
    const components = [component("a", ["a.ts"]), component("b", ["b.ts"])];
    const cycles: Cycle[] = [{ componentIds: ["a", "b"], evidenceFiles: ["a.ts", "b.ts"] }];
    const risks = detectDeterministicRisks({
      components,
      dependencies: [],
      cycles,
      couplingScores: { a: 0, b: 0 },
    });
    const cycleRisks = risks.filter((r) => r.id.startsWith("risk-cycle"));
    expect(cycleRisks).toHaveLength(1);
    expect(cycleRisks[0].severity).toBe("high");
  });
});

describe("detectDeterministicRisks — FR-5.2 high coupling", () => {
  it("flags a component above the coupling threshold, severity medium", () => {
    const components = [component("hub", ["hub.ts"])];
    const risks = detectDeterministicRisks({
      components,
      dependencies: [],
      cycles: [],
      couplingScores: { hub: 0.9 },
    });
    const couplingRisks = risks.filter((r) => r.id.startsWith("risk-coupling"));
    expect(couplingRisks).toHaveLength(1);
    expect(couplingRisks[0].severity).toBe("medium");
  });

  it("does not flag a component at or below the threshold", () => {
    const components = [component("calm", ["calm.ts"])];
    const risks = detectDeterministicRisks({
      components,
      dependencies: [],
      cycles: [],
      couplingScores: { calm: 0.1 },
    });
    expect(risks.filter((r) => r.id.startsWith("risk-coupling"))).toHaveLength(0);
  });
});

describe("detectDeterministicRisks — FR-5.3 single point of failure", () => {
  it("flags a db component with >= 3 incoming edges and no redundancy, severity high", () => {
    const components = [
      component("svc-a", ["a.ts"]),
      component("svc-b", ["b.ts"]),
      component("svc-c", ["c.ts"]),
      component("db", ["db.ts"], { type: "database" }),
    ];
    const dependencies: DependencyEdge[] = [
      { from: "svc-a", to: "db", evidenceFiles: ["a.ts"] },
      { from: "svc-b", to: "db", evidenceFiles: ["b.ts"] },
      { from: "svc-c", to: "db", evidenceFiles: ["c.ts"] },
    ];
    const risks = detectDeterministicRisks({ components, dependencies, cycles: [], couplingScores: {} });
    const spofRisks = risks.filter((r) => r.id.startsWith("risk-spof"));
    expect(spofRisks).toHaveLength(1);
    expect(spofRisks[0].severity).toBe("high");
  });

  it("does not flag when a redundant component of the same type exists", () => {
    const components = [
      component("svc-a", ["a.ts"]),
      component("svc-b", ["b.ts"]),
      component("svc-c", ["c.ts"]),
      component("db1", ["db1.ts"], { type: "database" }),
      component("db2", ["db2.ts"], { type: "database" }),
    ];
    const dependencies: DependencyEdge[] = [
      { from: "svc-a", to: "db1", evidenceFiles: ["a.ts"] },
      { from: "svc-b", to: "db1", evidenceFiles: ["b.ts"] },
      { from: "svc-c", to: "db1", evidenceFiles: ["c.ts"] },
    ];
    const risks = detectDeterministicRisks({ components, dependencies, cycles: [], couplingScores: {} });
    expect(risks.filter((r) => r.id.startsWith("risk-spof"))).toHaveLength(0);
  });
});

describe("detectDeterministicRisks — FR-5.4 direct multi-module DB access", () => {
  it("flags >= 2 components importing the same DB package directly, severity medium", () => {
    const components = [component("orders", ["orders.ts"]), component("billing", ["billing.ts"])];
    const integrations: IntegrationHit[] = [
      { file: "orders.ts", package: "pg", kind: "database" },
      { file: "billing.ts", package: "pg", kind: "database" },
    ];
    const risks = detectDeterministicRisks({
      components,
      dependencies: [],
      cycles: [],
      couplingScores: {},
      integrations,
    });
    const multiRisks = risks.filter((r) => r.id.startsWith("risk-multimodule-db"));
    expect(multiRisks).toHaveLength(1);
    expect(multiRisks[0].severity).toBe("medium");
  });
});

describe("detectDeterministicRisks — clean fixture", () => {
  it("produces no false positives", () => {
    const components = [component("solo", ["solo.ts"])];
    const risks = detectDeterministicRisks({
      components,
      dependencies: [],
      cycles: [],
      couplingScores: { solo: 0 },
      integrations: [],
    });
    expect(risks).toHaveLength(0);
  });
});
