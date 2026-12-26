// TASKS.md T5.1 acceptance tests.
import { describe, it, expect } from "vitest";
import { assembleArchitectureAnalysis, InvalidArchitectureAnalysisError } from "./architectureGenerator.js";

describe("assembleArchitectureAnalysis (T5.1)", () => {
  it("assembles stats and validates against the Zod schema", () => {
    const analysis = assembleArchitectureAnalysis({
      repository: { url: "https://github.com/example/app", branch: "main", commitSha: "sha1" },
      components: [
        {
          id: "a",
          name: "A",
          type: "service",
          description: "desc",
          sourceFiles: ["a.ts"],
          confidence: "verified",
        },
      ],
      dependencies: [],
      risks: [],
    });

    expect(analysis.stats).toEqual({ componentCount: 1, dependencyCount: 0, riskCount: 0 });
  });

  it("throws a typed error instead of emitting invalid data", () => {
    expect(() =>
      assembleArchitectureAnalysis({
        repository: { url: "https://github.com/example/app", branch: "main", commitSha: "sha1" },
        components: [
          {
            id: "a",
            name: "A",
            type: "service",
            description: "desc",
            sourceFiles: [], // invalid — must be non-empty (FR-3.2)
            confidence: "verified",
          },
        ],
        dependencies: [],
        risks: [],
      }),
    ).toThrow(InvalidArchitectureAnalysisError);
  });
});
