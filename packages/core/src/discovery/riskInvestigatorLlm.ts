// SPEC.md FR-5.5 — LLM-assisted layering-violation / duplicate-implementation
// heuristics. TASKS.md T6.1: fed the component+dependency graph only (never
// raw source); every finding must cite sourceFiles already present in the
// input — findings citing unknown files are filtered out, not trusted.
import { z } from "zod";
import type { Component, DependencyEdge, RiskFinding } from "../schemas/architecture.js";
import type { LlmAdapter } from "../llm/adapter.js";

export interface LlmRiskInput {
  components: Component[];
  dependencies: DependencyEdge[];
}

const LlmRiskResponseSchema = z.object({
  risks: z.array(
    z.object({
      severity: z.enum(["high", "medium", "low"]),
      title: z.string(),
      description: z.string(),
      evidenceFiles: z.array(z.string()).min(1),
    }),
  ),
});

export function buildRiskPrompt(input: LlmRiskInput): string {
  return [
    "You are reviewing a software architecture for layering violations and",
    "duplicate-implementation anti-patterns. You are given ONLY the component",
    "graph below (not source code). Every finding's evidenceFiles must be a",
    "subset of the sourceFiles listed for the referenced components — never",
    "invent a file path.",
    JSON.stringify(
      {
        components: input.components.map((c) => ({
          id: c.id,
          name: c.name,
          type: c.type,
          sourceFiles: c.sourceFiles,
        })),
        dependencies: input.dependencies,
      },
      null,
      2,
    ),
    "Respond with JSON: { risks: [{ severity, title, description, evidenceFiles }] }.",
  ].join("\n");
}

/** TASKS.md T6.1. Returns [] if the LLM proposes nothing usable — never
 *  throws on a hallucinated citation, it just drops that finding. */
export async function investigateLlmRisks(
  input: LlmRiskInput,
  llm: LlmAdapter,
): Promise<RiskFinding[]> {
  const allowedFiles = new Set(input.components.flatMap((c) => c.sourceFiles));
  const prompt = buildRiskPrompt(input);

  const response = await llm.generateStructured(prompt, LlmRiskResponseSchema);

  return response.risks
    .map((r, i) => ({
      id: `risk-llm-${i}`,
      severity: r.severity,
      title: r.title,
      description: r.description,
      evidence: r.evidenceFiles.filter((f) => allowedFiles.has(f)).map((file) => ({ file })),
      confidence: "inferred" as const,
    }))
    .filter((r) => r.evidence.length > 0); // reject findings with zero verifiable evidence
}
