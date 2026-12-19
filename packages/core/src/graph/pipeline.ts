// LangGraph.js pipeline wiring per PLAN.md §3. Six nodes threading a single
// AnalysisState; each node's internal implementation is delegated to
// ../ingestion / ../analysis / ../llm so this file stays pure orchestration.
import { Annotation, StateGraph, END, START } from "@langchain/langgraph";
import type { ArchitectureAnalysis } from "../schemas/architecture.js";
import { NotImplementedRepoScanner } from "../ingestion/repoScanner.js";
import { NotImplementedCodeStructureAnalyzer } from "../analysis/codeStructureAnalyzer.js";

// AnalysisState — each node reads/writes a well-defined slice (PLAN.md §3).
const AnalysisState = Annotation.Root({
  repoUrl: Annotation<string>(),
  branch: Annotation<string | undefined>(),
  scan: Annotation<Awaited<ReturnType<NotImplementedRepoScanner["scan"]>> | undefined>(),
  structure: Annotation<Awaited<ReturnType<NotImplementedCodeStructureAnalyzer["analyze"]>> | undefined>(),
  result: Annotation<ArchitectureAnalysis | undefined>(),
});

const repoScanner = new NotImplementedRepoScanner();
const codeStructureAnalyzer = new NotImplementedCodeStructureAnalyzer();

async function repoScannerNode(state: typeof AnalysisState.State) {
  const scan = await repoScanner.scan(state.repoUrl, state.branch);
  return { scan };
}

async function codeStructureAnalyzerNode(state: typeof AnalysisState.State) {
  // Deterministic only (FR-2.1) — this node must never call the llm/ adapter.
  const structure = await codeStructureAnalyzer.analyze([]);
  return { structure };
}

async function architectureDiscoveryNode(_state: typeof AnalysisState.State) {
  throw new Error("architectureDiscovery node not implemented yet (see TASKS.md Phase 4)");
}

async function dependencyAnalyzerNode(_state: typeof AnalysisState.State) {
  throw new Error("dependencyAnalyzer node not implemented yet (see TASKS.md Phase 3)");
}

async function riskInvestigatorNode(_state: typeof AnalysisState.State) {
  throw new Error("riskInvestigator node not implemented yet (see TASKS.md Phase 3/6)");
}

async function architectureGeneratorNode(_state: typeof AnalysisState.State) {
  throw new Error("architectureGenerator node not implemented yet (see TASKS.md Phase 5)");
}

export function buildAnalysisGraph() {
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
