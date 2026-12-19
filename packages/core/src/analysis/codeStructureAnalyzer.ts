// SPEC.md FR-2 Static Code Analysis. Deterministic only — this module must
// NEVER import from ../llm (enforced by TASKS.md Phase 2 lint rule). Real
// parsing via ts-morph lands in TASKS.md T2.1–T2.5.
export interface ImportEdge {
  from: string; // file path
  to: string; // resolved file path
}

export interface RouteInfo {
  file: string;
  method: string;
  path: string;
}

export interface IntegrationHit {
  file: string;
  package: string;
  kind: "database" | "cache" | "queue";
}

export interface CodeStructure {
  fileGraph: ImportEdge[];
  routes: RouteInfo[];
  integrations: IntegrationHit[];
}

export interface CodeStructureAnalyzer {
  analyze(files: { path: string; content: string }[]): Promise<CodeStructure>;
}

/** TASKS.md T2.1–T2.5 — not yet implemented. */
export class NotImplementedCodeStructureAnalyzer implements CodeStructureAnalyzer {
  async analyze(): Promise<CodeStructure> {
    throw new Error("CodeStructureAnalyzer not implemented yet (see TASKS.md Phase 2)");
  }
}
