// SPEC.md FR-8 Conversational Exploration. TASKS.md T7.1 (retrieval) + T7.2
// (chat subgraph). No vector DB for M1 — keyword match over component
// descriptions/file paths plus 1-hop import-graph proximity.
import { z } from "zod";
import type { ArchitectureAnalysis, ChatAnswer, Component } from "../schemas/architecture.js";
import type { LlmAdapter } from "../llm/adapter.js";
import { NotImplementedLlmAdapter } from "../llm/adapter.js";

const CANNOT_VERIFY = "I can't verify an answer to that from the analyzed repository.";

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length > 2);
}

function componentTokens(c: Component): Set<string> {
  return new Set(tokenize([c.name, c.description, c.id, ...c.sourceFiles].join(" ")));
}

/** T7.1 — keyword match + 1-hop dependency-graph proximity, no vector DB. */
export function retrieve(question: string, analysis: ArchitectureAnalysis): Component[] {
  const tokens = tokenize(question);
  if (tokens.length === 0) return [];

  const directHits = analysis.components.filter((c) => {
    const haystack = componentTokens(c);
    return tokens.some((t) => haystack.has(t));
  });

  if (directHits.length === 0) return [];

  const directIds = new Set(directHits.map((c) => c.id));
  const neighborIds = new Set<string>();
  for (const dep of analysis.dependencies) {
    if (directIds.has(dep.from)) neighborIds.add(dep.to);
    if (directIds.has(dep.to)) neighborIds.add(dep.from);
  }

  const neighbors = analysis.components.filter((c) => neighborIds.has(c.id) && !directIds.has(c.id));
  return [...directHits, ...neighbors];
}

const ChatLlmResponseSchema = z.object({
  answer: z.string(),
  citedFiles: z.array(z.string()),
});

function buildChatPrompt(question: string, evidence: Component[]): string {
  return [
    "Answer the question using ONLY the evidence below. If the evidence is",
    "insufficient, say you cannot verify the answer rather than guessing.",
    "Every file you cite in citedFiles must come from the evidence's sourceFiles.",
    `Question: ${question}`,
    "Evidence:",
    JSON.stringify(
      evidence.map((c) => ({ name: c.name, description: c.description, sourceFiles: c.sourceFiles })),
      null,
      2,
    ),
  ].join("\n");
}

/** Deterministic fallback used when no LLM provider is configured — still
 *  evidence-constrained, just without free-form LLM prose. */
function heuristicAnswer(question: string, evidence: Component[]): ChatAnswer {
  const answer = evidence
    .map((c) => `${c.name}: ${c.description}`)
    .join(" ");
  return {
    answer: `Based on the analyzed components: ${answer}`,
    citations: evidence.flatMap((c) => c.sourceFiles.map((file) => ({ file }))),
  };
}

/** T7.2 — single LLM call constrained to retrieved evidence; explicit
 *  "cannot verify" fallback when retrieval is empty (FR-8.3). */
export async function answerQuestion(
  question: string,
  analysis: ArchitectureAnalysis,
  llm: LlmAdapter,
): Promise<ChatAnswer> {
  const evidence = retrieve(question, analysis);
  if (evidence.length === 0) {
    return { answer: CANNOT_VERIFY, citations: [] };
  }

  if (llm instanceof NotImplementedLlmAdapter) {
    return heuristicAnswer(question, evidence);
  }

  const allowedFiles = new Set(evidence.flatMap((c) => c.sourceFiles));
  const prompt = buildChatPrompt(question, evidence);
  const response = await llm.generateStructured(prompt, ChatLlmResponseSchema);

  const citations = response.citedFiles.filter((f) => allowedFiles.has(f)).map((file) => ({ file }));
  if (citations.length === 0) {
    return { answer: CANNOT_VERIFY, citations: [] };
  }

  return { answer: response.answer, citations };
}
