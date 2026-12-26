// TASKS.md T3.2–T3.3 acceptance tests.
import { describe, it, expect } from "vitest";
import { analyzeDependencies } from "./dependencyAnalyzer.js";
import type { Component } from "../schemas/architecture.js";
import type { ImportEdge } from "./codeStructureAnalyzer.js";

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

describe("analyzeDependencies — component rollup (T3.1)", () => {
  it("rolls file edges up to component edges, dropping self-loops", () => {
    const components = [component("a", ["a1.ts"]), component("b", ["b1.ts"])];
    const fileGraph: ImportEdge[] = [
      { from: "a1.ts", to: "b1.ts" },
      { from: "a1.ts", to: "a1.ts" }, // self import, should be ignored
    ];
    const result = analyzeDependencies(components, fileGraph);
    expect(result.dependencies).toEqual([{ from: "a", to: "b", evidenceFiles: ["a1.ts", "b1.ts"] }]);
  });
});

describe("analyzeDependencies — cycle detection (T3.2)", () => {
  it("detects a known 2-node cycle with correct evidence edges", () => {
    const components = [component("a", ["a.ts"]), component("b", ["b.ts"]), component("c", ["c.ts"])];
    const fileGraph: ImportEdge[] = [
      { from: "a.ts", to: "b.ts" },
      { from: "b.ts", to: "a.ts" },
      { from: "a.ts", to: "c.ts" }, // acyclic edge, not part of the cycle
    ];
    const result = analyzeDependencies(components, fileGraph);
    expect(result.cycles).toHaveLength(1);
    expect(result.cycles[0].componentIds.sort()).toEqual(["a", "b"]);
    expect(result.cycles[0].evidenceFiles.sort()).toEqual(["a.ts", "b.ts"]);
  });

  it("reports no cycles on an acyclic graph", () => {
    const components = [component("a", ["a.ts"]), component("b", ["b.ts"])];
    const result = analyzeDependencies(components, [{ from: "a.ts", to: "b.ts" }]);
    expect(result.cycles).toHaveLength(0);
  });
});

describe("analyzeDependencies — coupling score (T3.3)", () => {
  it("computes (incoming + outgoing) / total components", () => {
    const components = [component("a", ["a.ts"]), component("b", ["b.ts"]), component("c", ["c.ts"]), component("d", ["d.ts"])];
    const fileGraph: ImportEdge[] = [
      { from: "a.ts", to: "b.ts" },
      { from: "c.ts", to: "b.ts" },
      { from: "d.ts", to: "b.ts" },
    ];
    const result = analyzeDependencies(components, fileGraph);
    // b has 3 incoming edges out of 4 total components -> 0.75
    expect(result.couplingScores.b).toBeCloseTo(0.75);
    expect(result.couplingScores.a).toBeCloseTo(0.25);
  });
});
