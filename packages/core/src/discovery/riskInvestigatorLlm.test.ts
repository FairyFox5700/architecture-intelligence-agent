// TASKS.md T6.1 acceptance tests.
import { describe, it, expect, vi } from "vitest";
import { investigateLlmRisks } from "./riskInvestigatorLlm.js";
import type { Component } from "../schemas/architecture.js";
import type { LlmAdapter } from "../llm/adapter.js";

function component(id: string, files: string[]): Component {
  return { id, name: id, type: "service", description: id, sourceFiles: files, confidence: "verified" };
}

describe("investigateLlmRisks (T6.1)", () => {
  it("keeps findings whose evidence cites real sourceFiles", async () => {
    const components = [component("a", ["a.ts"]), component("b", ["b.ts"])];
    const llm: LlmAdapter = {
      generateStructured: vi.fn().mockResolvedValue({
        risks: [
          {
            severity: "medium",
            title: "Duplicate implementation",
            description: "a.ts and b.ts implement similar logic.",
            evidenceFiles: ["a.ts", "b.ts"],
          },
        ],
      }),
      generateText: vi.fn(),
    };

    const risks = await investigateLlmRisks({ components, dependencies: [] }, llm);
    expect(risks).toHaveLength(1);
    expect(risks[0].confidence).toBe("inferred");
    expect(risks[0].evidence).toEqual([{ file: "a.ts" }, { file: "b.ts" }]);
  });

  it("drops a finding that cites a file not present in the component graph", async () => {
    const components = [component("a", ["a.ts"])];
    const llm: LlmAdapter = {
      generateStructured: vi.fn().mockResolvedValue({
        risks: [
          {
            severity: "low",
            title: "Hallucinated finding",
            description: "cites a file that doesn't exist",
            evidenceFiles: ["made-up-file.ts"],
          },
        ],
      }),
      generateText: vi.fn(),
    };

    const risks = await investigateLlmRisks({ components, dependencies: [] }, llm);
    expect(risks).toHaveLength(0);
  });

  it("only passes the component/dependency graph to the LLM, never raw source", async () => {
    const components = [component("a", ["a.ts"])];
    const generateStructured = vi.fn().mockResolvedValue({ risks: [] });
    const llm: LlmAdapter = { generateStructured, generateText: vi.fn() };

    await investigateLlmRisks({ components, dependencies: [] }, llm);
    const [prompt] = generateStructured.mock.calls[0];
    expect(prompt).not.toContain("function"); // no source code bodies in the prompt
    expect(prompt).toContain("a.ts");
  });
});
