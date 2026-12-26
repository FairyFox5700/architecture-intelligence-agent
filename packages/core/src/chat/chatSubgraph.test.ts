// TASKS.md T7.2 acceptance tests — 5 example questions against a known
// fixture, each returning a non-empty citation list or the explicit
// "cannot verify" fallback (FR-8.3).
import { describe, it, expect, vi } from "vitest";
import { answerQuestion, retrieve } from "./chatSubgraph.js";
import { NotImplementedLlmAdapter } from "../llm/adapter.js";
import type { ArchitectureAnalysis } from "../schemas/architecture.js";
import type { LlmAdapter } from "../llm/adapter.js";

const fixture: ArchitectureAnalysis = {
  repository: { url: "https://github.com/example/app", branch: "main", commitSha: "sha1" },
  components: [
    {
      id: "auth",
      name: "Auth Service",
      type: "service",
      description: "Handles user authentication and session tokens.",
      sourceFiles: ["src/auth/service.ts"],
      confidence: "verified",
    },
    {
      id: "db",
      name: "Postgres Database",
      type: "database",
      description: "Primary Postgres database accessed via pg.",
      sourceFiles: ["src/db/pool.ts"],
      confidence: "verified",
    },
    {
      id: "orders",
      name: "Orders Service",
      type: "service",
      description: "Processes customer orders.",
      sourceFiles: ["src/orders/service.ts"],
      confidence: "verified",
    },
  ],
  dependencies: [
    { from: "auth", to: "db", evidenceFiles: ["src/auth/service.ts", "src/db/pool.ts"] },
    { from: "orders", to: "db", evidenceFiles: ["src/orders/service.ts", "src/db/pool.ts"] },
  ],
  risks: [],
  stats: { componentCount: 3, dependencyCount: 2, riskCount: 0 },
};

describe("retrieve (T7.1)", () => {
  it("finds direct keyword hits plus 1-hop dependency neighbors", () => {
    const results = retrieve("How does authentication work?", fixture);
    const ids = results.map((c) => c.id);
    expect(ids).toContain("auth");
    expect(ids).toContain("db"); // 1-hop neighbor of auth
  });

  it("returns empty when nothing matches", () => {
    expect(retrieve("what is the weather today", fixture)).toEqual([]);
  });
});

describe("answerQuestion — 5 example questions (T7.2)", () => {
  const heuristicLlm = new NotImplementedLlmAdapter();

  const questions = [
    "How does authentication work?",
    "What database does this project use?",
    "How are orders processed?",
    "What talks to the database?",
    "Describe the auth service.",
  ];

  it.each(questions)('answers "%s" with a non-empty citation list or the cannot-verify fallback', async (q) => {
    const result = await answerQuestion(q, fixture, heuristicLlm);
    const isFallback = result.citations.length === 0 && /cannot verify|can't verify/i.test(result.answer);
    expect(result.citations.length > 0 || isFallback).toBe(true);
  });

  it("returns the explicit cannot-verify fallback when retrieval is empty (FR-8.3)", async () => {
    const result = await answerQuestion("what color is the sky", fixture, heuristicLlm);
    expect(result.citations).toEqual([]);
    expect(result.answer).toMatch(/cannot verify|can't verify/i);
  });

  it("uses the LLM when configured, constrained to retrieved evidence", async () => {
    const llm: LlmAdapter = {
      generateStructured: vi.fn().mockResolvedValue({
        answer: "Auth Service handles authentication and talks to Postgres.",
        citedFiles: ["src/auth/service.ts", "src/db/pool.ts"],
      }),
      generateText: vi.fn(),
    };
    const result = await answerQuestion("How does authentication work?", fixture, llm);
    expect(result.citations).toEqual([
      { file: "src/auth/service.ts" },
      { file: "src/db/pool.ts" },
    ]);
  });

  it("falls back to cannot-verify if the LLM cites files outside the retrieved evidence", async () => {
    const llm: LlmAdapter = {
      generateStructured: vi.fn().mockResolvedValue({
        answer: "hallucinated",
        citedFiles: ["made-up-file.ts"],
      }),
      generateText: vi.fn(),
    };
    const result = await answerQuestion("How does authentication work?", fixture, llm);
    expect(result.citations).toEqual([]);
    expect(result.answer).toMatch(/cannot verify|can't verify/i);
  });
});
