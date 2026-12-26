// LangGraph.js pipeline wiring per PLAN.md §3. Six nodes threading a single
// AnalysisState; each node's internal implementation is delegated to
// ../ingestion / ../analysis / ../discovery / ../generation so this file
// stays pure orchestration (TASKS.md T5.3).
import { Annotation, StateGraph, END, START } from "@langchain/langgraph";
import type { ArchitectureAnalysis } from "../schemas/architecture.js";
import type { RepoScanner, RepoScanResult } from "../ingestion/repoScanner.js";
import { GithubRepoScanner } from "../ingestion/repoScanner.js";
import type { CodeStructureAnalyzer, CodeStructure } from "../analysis/codeStructureAnalyzer.js";
import { TsMorphCodeStructureAnalyzer } from "../analysis/codeStructureAnalyzer.js";
import { analyzeDependencies, type DependencyAnalysisResult } from "../analysis/dependencyAnalyzer.js";
import { detectDeterministicRisks } from "../analysis/riskInvestigator.js";
import { investigateLlmRisks } from "../discovery/riskInvestigatorLlm.js";
import { discoverComponents } from "../discovery/architectureDiscovery.js";
import { assembleArchitectureAnalysis } from "../generation/architectureGenerator.js";
import { createLlmAdapter, NotImplementedLlmAdapter, type LlmAdapter } from "../llm/adapter.js";
import { cacheKey, FilesystemCacheStore, type CacheStore } from "../cache/store.js";
import type { Component } from "../schemas/architecture.js";

export interface PipelineDependencies {
  scanner?: RepoScanner & { fetchFileContents?: (paths: string[]) => Promise<{ path: string; content: string }[]> };
  codeStructureAnalyzer?: CodeStructureAnalyzer;
  llm?: LlmAdapter;
  cache?: CacheStore;
}

// AnalysisState — each node reads/writes a well-defined slice (PLAN.md §3).
const AnalysisState = Annotation.Root({
  repoUrl: Annotation<string>(),
  branch: Annotation<string | undefined>(),
  scan: Annotation<RepoScanResult | undefined>(),
  sourceFiles: Annotation<{ path: string; content: string }[] | undefined>(),
  structure: Annotation<CodeStructure | undefined>(),
  components: Annotation<Component[] | undefined>(),
  dependencyResult: Annotation<DependencyAnalysisResult | undefined>(),
  risks: Annotation<ArchitectureAnalysis["risks"] | undefined>(),
  result: Annotation<ArchitectureAnalysis | undefined>(),
  fromCache: Annotation<boolean | undefined>(),
});

export function buildAnalysisGraph(deps: PipelineDependencies = {}) {
  const scanner = deps.scanner ?? new GithubRepoScanner({ token: process.env.GITHUB_TOKEN });
  const codeStructureAnalyzer = deps.codeStructureAnalyzer ?? new TsMorphCodeStructureAnalyzer();
  const llm = deps.llm ?? createLlmAdapter();
  const cache = deps.cache ?? new FilesystemCacheStore();

  async function repoScannerNode(state: typeof AnalysisState.State) {
    const scan = await scanner.scan(state.repoUrl, state.branch);

    // NFR-2 — skip the rest of the pipeline entirely on a cache hit.
    const key = cacheKey(state.repoUrl, scan.branch, scan.commitSha);
    const cached = await cache.get<ArchitectureAnalysis>(key);
    if (cached) return { scan, result: cached, fromCache: true };

    return { scan, fromCache: false };
  }

  async function codeStructureAnalyzerNode(state: typeof AnalysisState.State) {
    if (state.fromCache) return {};
    const scan = state.scan!;
    const sourceFilePaths = scan.files.filter((f) => f.role === "source").map((f) => f.path);

    const sourceFiles = scanner.fetchFileContents
      ? await scanner.fetchFileContents(sourceFilePaths)
      : [];

    // Deterministic only (FR-2.1) — this node must never call the llm/ adapter.
    const structure = await codeStructureAnalyzer.analyze(sourceFiles);
    return { sourceFiles, structure };
  }

  async function architectureDiscoveryNode(state: typeof AnalysisState.State) {
    if (state.fromCache) return {};
    const scan = state.scan!;
    const discoveryFiles = scan.files.map((f) => ({ path: f.path, role: f.role }));
    const components = await discoverComponents(discoveryFiles, llm);
    return { components };
  }

  async function dependencyAnalyzerNode(state: typeof AnalysisState.State) {
    if (state.fromCache) return {};
    const dependencyResult = analyzeDependencies(state.components!, state.structure!.fileGraph);
    return { dependencyResult };
  }

  async function riskInvestigatorNode(state: typeof AnalysisState.State) {
    if (state.fromCache) return {};
    const deterministic = detectDeterministicRisks({
      components: state.components!,
      dependencies: state.dependencyResult!.dependencies,
      cycles: state.dependencyResult!.cycles,
      couplingScores: state.dependencyResult!.couplingScores,
      integrations: state.structure!.integrations,
    });

    // FR-5.5 — LLM-assisted pass, skipped when no provider is configured.
    const llmRisks =
      llm instanceof NotImplementedLlmAdapter
        ? []
        : await investigateLlmRisks(
            {
              components: state.components!,
              dependencies: state.dependencyResult!.dependencies,
            },
            llm,
          );

    return { risks: [...deterministic, ...llmRisks] };
  }

  async function architectureGeneratorNode(state: typeof AnalysisState.State) {
    if (state.fromCache) return {};
    const scan = state.scan!;
    const result = assembleArchitectureAnalysis({
      repository: { url: state.repoUrl, branch: scan.branch, commitSha: scan.commitSha },
      components: state.components!,
      dependencies: state.dependencyResult!.dependencies,
      risks: state.risks!,
    });

    const key = cacheKey(state.repoUrl, scan.branch, scan.commitSha);
    await cache.set(key, result);

    return { result };
  }

  const graph = new StateGraph(AnalysisState)
    .addNode("repoScanner", repoScannerNode)
    .addNode("codeStructureAnalyzer", codeStructureAnalyzerNode)
    .addNode("architectureDiscovery", architectureDiscoveryNode)
    .addNode("dependencyAnalyzer", dependencyAnalyzerNode)
    .addNode("riskInvestigator", riskInvestigatorNode)
    .addNode("architectureGenerator", architectureGeneratorNode)
    .addEdge(START, "repoScanner")
    .addEdge("repoScanner", "codeStructureAnalyzer")
    .addEdge("codeStructureAnalyzer", "architectureDiscovery")
    .addEdge("architectureDiscovery", "dependencyAnalyzer")
    .addEdge("dependencyAnalyzer", "riskInvestigator")
    .addEdge("riskInvestigator", "architectureGenerator")
    .addEdge("architectureGenerator", END);

  return graph.compile();
}

/** Convenience wrapper used by server.ts — runs the graph to completion and
 *  returns the validated ArchitectureAnalysis. */
export async function runAnalysis(
  repoUrl: string,
  branch: string | undefined,
  deps: PipelineDependencies = {},
): Promise<ArchitectureAnalysis> {
  const graph = buildAnalysisGraph(deps);
  const finalState = await graph.invoke({ repoUrl, branch });
  if (!finalState.result) throw new Error("Pipeline completed without producing a result");
  return finalState.result;
}
