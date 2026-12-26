// TASKS.md T5.3 integration test — wires fake RepoScanner/CodeStructureAnalyzer
// /LlmAdapter/CacheStore so the full graph runs without any network access,
// then verifies NFR-2 cache-hit short-circuiting.
import { describe, it, expect, vi } from "vitest";
import { runAnalysis } from "./pipeline.js";
import { InMemoryCacheStore } from "../cache/store.js";
import type { RepoScanResult } from "../ingestion/repoScanner.js";
import type { CodeStructure } from "../analysis/codeStructureAnalyzer.js";
import type { LlmAdapter } from "../llm/adapter.js";

function fakeScan(): RepoScanResult {
  return {
    files: [
      { path: "src/orders/handler.ts", role: "source", sizeBytes: 100 },
      { path: "src/billing/handler.ts", role: "source", sizeBytes: 100 },
    ],
    entryPoints: [],
    languages: { TypeScript: 2 },
    commitSha: "sha-fixed",
    branch: "main",
  };
}

function buildFakeDeps() {
  const scan = fakeScan();
  const scanner = {
    scan: vi.fn().mockResolvedValue(scan),
    fetchFileContents: vi.fn().mockResolvedValue([
      { path: "src/orders/handler.ts", content: `import { Pool } from "pg";` },
      { path: "src/billing/handler.ts", content: `import { Pool } from "pg";` },
    ]),
  };
  const codeStructureAnalyzer = {
    analyze: vi.fn().mockResolvedValue({
      fileGraph: [],
      exports: [],
      routes: [],
      integrations: [
        { file: "src/orders/handler.ts", package: "pg", kind: "database" },
        { file: "src/billing/handler.ts", package: "pg", kind: "database" },
      ],
    } satisfies CodeStructure),
  };
  const llm: LlmAdapter = {
    generateStructured: vi.fn().mockResolvedValue({ risks: [] }),
    generateText: vi.fn(),
  };
  const cache = new InMemoryCacheStore();
  return { scanner, codeStructureAnalyzer, llm, cache };
}

describe("runAnalysis pipeline (T5.3)", () => {
  it("runs all nodes and returns a validated ArchitectureAnalysis", async () => {
    const deps = buildFakeDeps();
    const result = await runAnalysis("https://github.com/example/app", undefined, deps);

    expect(result.repository).toEqual({
      url: "https://github.com/example/app",
      branch: "main",
      commitSha: "sha-fixed",
    });
    expect(result.components.map((c) => c.id).sort()).toEqual(["src/billing", "src/orders"]);
    // FR-5.4 — both components import "pg" directly -> multi-module DB access risk.
    expect(result.risks.some((r) => r.id.startsWith("risk-multimodule-db"))).toBe(true);
    expect(result.stats.componentCount).toBe(2);
  });

  it("skips re-running analysis on a second call for an unchanged commit (NFR-2)", async () => {
    const deps = buildFakeDeps();
    const first = await runAnalysis("https://github.com/example/app", undefined, deps);
    const second = await runAnalysis("https://github.com/example/app", undefined, deps);

    expect(second).toEqual(first);
    // Only the scanner is invoked again (to resolve the commit sha / cache key);
    // analysis/LLM-touching work is NOT repeated.
    expect(deps.scanner.fetchFileContents).toHaveBeenCalledTimes(1);
    expect(deps.codeStructureAnalyzer.analyze).toHaveBeenCalledTimes(1);
  });
});
