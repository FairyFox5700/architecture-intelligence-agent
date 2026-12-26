// TASKS.md T4.2–T4.3 acceptance tests.
import { describe, it, expect, vi } from "vitest";
import { deterministicGroup, discoverComponents } from "./architectureDiscovery.js";
import { NotImplementedLlmAdapter, type LlmAdapter } from "../llm/adapter.js";

describe("deterministicGroup (T4.2)", () => {
  it("groups files under packages/<name> and src/<name> before any LLM call", () => {
    const files = [
      { path: "packages/core/src/index.ts", role: "source" as const },
      { path: "src/orders/handler.ts", role: "source" as const },
      { path: "src/orders/model.ts", role: "source" as const },
      { path: "README.md", role: "other" as const },
      { path: "loose-script.ts", role: "source" as const },
    ];
    const { groups, ungrouped } = deterministicGroup(files);

    expect(groups.get("packages/core")).toEqual(["packages/core/src/index.ts"]);
    expect(groups.get("src/orders")).toEqual(["src/orders/handler.ts", "src/orders/model.ts"]);
    expect(ungrouped).toEqual(["loose-script.ts"]);
  });
});

describe("discoverComponents (T4.3)", () => {
  it("skips the LLM entirely when every file is deterministically grouped", async () => {
    const llm: LlmAdapter = {
      generateStructured: vi.fn(),
      generateText: vi.fn(),
    };
    const files = [{ path: "src/orders/handler.ts", role: "source" as const }];

    const components = await discoverComponents(files, llm);

    expect(llm.generateStructured).not.toHaveBeenCalled();
    expect(components).toHaveLength(1);
    expect(components[0].confidence).toBe("verified");
  });

  it("rejects an LLM response that invents a sourceFile not in the input list", async () => {
    const ungroupedFile = "loose-script.ts";
    const llm: LlmAdapter = {
      generateStructured: vi.fn().mockImplementation(async (_prompt, schema) => {
        // Simulate a hallucinating LLM citing a file that was never provided.
        return schema.parse({
          components: [
            {
              id: "fantasy",
              name: "Fantasy Component",
              type: "service",
              description: "invented",
              sourceFiles: ["this/file/does/not/exist.ts"],
            },
          ],
        });
      }),
      generateText: vi.fn(),
    };
    const files = [{ path: ungroupedFile, role: "source" as const }];

    await expect(discoverComponents(files, llm)).rejects.toThrow();
  });

  it("accepts a valid LLM response constrained to the given file list", async () => {
    const ungroupedFile = "loose-script.ts";
    const llm: LlmAdapter = {
      generateStructured: vi.fn().mockImplementation(async (_prompt, schema) => {
        return schema.parse({
          components: [
            {
              id: "loose",
              name: "Loose Script",
              type: "library",
              description: "A standalone utility script.",
              sourceFiles: [ungroupedFile],
            },
          ],
        });
      }),
      generateText: vi.fn(),
    };
    const files = [{ path: ungroupedFile, role: "source" as const }];

    const components = await discoverComponents(files, llm);
    expect(components).toHaveLength(1);
    expect(components[0].confidence).toBe("inferred");
    expect(components[0].sourceFiles).toEqual([ungroupedFile]);
  });

  it("falls back to deterministic top-level grouping when no LLM is configured", async () => {
    const noopLlm = new NotImplementedLlmAdapter();
    const files = [
      { path: "index.js", role: "source" as const },
      { path: "cli.js", role: "source" as const },
      { path: "lib/helper.js", role: "source" as const },
    ];

    const components = await discoverComponents(files, noopLlm);

    expect(components.every((c) => c.confidence === "verified")).toBe(true);
    const rootComponent = components.find((c) => c.id === "root");
    expect(rootComponent?.sourceFiles.sort()).toEqual(["cli.js", "index.js"]);
    const libComponent = components.find((c) => c.id === "lib");
    expect(libComponent?.sourceFiles).toEqual(["lib/helper.js"]);
  });
});
