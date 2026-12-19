// T0.2 acceptance test: a hand-written valid fixture parses; an invalid one throws.
import { describe, it, expect } from "vitest";
import { ArchitectureAnalysis } from "./architecture.js";

const validFixture = {
  repository: {
    url: "https://github.com/example/sample-app",
    branch: "main",
    commitSha: "abc123",
  },
  components: [
    {
      id: "api-gateway",
      name: "API Gateway",
      type: "application",
      description: "Entry point HTTP server.",
      sourceFiles: ["src/server.ts"],
      confidence: "verified",
    },
  ],
  dependencies: [],
  risks: [],
  stats: { componentCount: 1, dependencyCount: 0, riskCount: 0 },
};

describe("ArchitectureAnalysis schema", () => {
  it("accepts a valid fixture", () => {
    expect(() => ArchitectureAnalysis.parse(validFixture)).not.toThrow();
  });

  it("rejects a component with no sourceFiles (violates FR-3.2)", () => {
    const invalid = {
      ...validFixture,
      components: [{ ...validFixture.components[0], sourceFiles: [] }],
    };
    expect(() => ArchitectureAnalysis.parse(invalid)).toThrow();
  });

  it("rejects an unknown component type", () => {
    const invalid = {
      ...validFixture,
      components: [{ ...validFixture.components[0], type: "spaceship" }],
    };
    expect(() => ArchitectureAnalysis.parse(invalid)).toThrow();
  });
});
