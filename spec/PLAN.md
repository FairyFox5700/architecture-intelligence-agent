# PLAN — Technical Design (implements SPEC.md v1.0)

Every section below is traceable to one or more FR/NFR IDs from SPEC.md. Do not add capabilities here that aren't backed by a spec requirement; if one is needed, update SPEC.md first.

## 1. Monorepo Layout

```
architecture-intelligence-agent/
  spec/
    SPEC.md         # frozen requirements (source of truth)
    PLAN.md         # this file
    TASKS.md        # atomic task checklist, each task cites FR/NFR ids
  packages/
    core/           # LangGraph.js orchestration + deterministic analysis (Node/TS)
      src/
        schemas/        # Zod schemas = the FR-6 contract
        ingestion/       # FR-1
        analysis/        # FR-2, FR-4 (deterministic, no LLM)
        graph/           # LangGraph nodes/edges (FR-3, FR-5.5, FR-8 — LLM-touching)
        cache/           # NFR-2
        llm/             # provider-independent adapter (NFR-1)
        server.ts        # HTTP/stream endpoint consumed by web
    web/            # React + TypeScript frontend (FR-7, FR-8 UI)
      src/
        components/      # ArchitectureGraph, ComponentExplorer, RiskDashboard, Chat
        api/             # typed client for packages/core contract
  package.json      # pnpm workspaces root
  pnpm-workspace.yaml
```

## 2. Schemas (Zod) — the FR-6 contract

`packages/core/src/schemas/architecture.ts` defines (sketch, exact code in scaffold):

```ts
ComponentConfidence = z.enum(["verified", "inferred"])
ComponentType = z.enum(["application","service","database","cache","queue","worker","external-api","library"])

Component = z.object({
  id: z.string(),
  name: z.string(),
  type: ComponentType,
  description: z.string(),
  sourceFiles: z.array(z.string()).min(1),
  confidence: ComponentConfidence,
})

DependencyEdge = z.object({
  from: z.string(),       // component id
  to: z.string(),         // component id
  evidenceFiles: z.array(z.string()).min(1),
})

RiskSeverity = z.enum(["high","medium","low"])
RiskFinding = z.object({
  id: z.string(),
  severity: RiskSeverity,
  title: z.string(),
  description: z.string(),
  evidence: z.array(z.object({ file: z.string(), line: z.number().optional() })).min(1),
  confidence: ComponentConfidence,
})

ArchitectureAnalysis = z.object({
  repository: z.object({ url: z.string(), branch: z.string(), commitSha: z.string() }),
  components: z.array(Component),
  dependencies: z.array(DependencyEdge),
  risks: z.array(RiskFinding),
  stats: z.object({
    componentCount: z.number(),
    dependencyCount: z.number(),
    riskCount: z.number(),
  }),
})
```

This is the ONLY object the frontend consumes (FR-6.2). All LangGraph node outputs reduce into this shape; nodes never return ad hoc JSON to the UI.

## 3. LangGraph.js Pipeline (6 nodes, per original design)

State object (`AnalysisState`) threads through all nodes; each node reads/writes a well-defined slice so nodes stay independently testable.

1. **repoScanner** (FR-1) — pure TS, no LLM. GitHub API client with ETag caching + backoff. Output: `{ files: FileMeta[], entryPoints: string[], languages: Record<string, number> }`.
2. **codeStructureAnalyzer** (FR-2) — pure TS, ts-morph. Output: `{ fileGraph: ImportEdge[], exports: Map<file, Symbol[]>, routes: RouteInfo[], integrations: IntegrationHit[] }`. **No LLM call in this node — enforced by code review / lint rule (no llm import in this file).**
3. **architectureDiscovery** (FR-3) — deterministic grouping first, then ONE batched LLM call per group of ungrouped files to name/classify. Output: `{ components: Component[] }`.
4. **dependencyAnalyzer** (FR-4) — pure TS graph algorithms (cycle detection, coupling score) over `fileGraph` rolled up by `components`. Output: `{ dependencies: DependencyEdge[], cycles: Cycle[] }`.
5. **riskInvestigator** (FR-5) — runs FR-5.1–5.4 deterministically first; only feeds the resulting component/dependency graph (not raw source) to the LLM for FR-5.5. Output: `{ risks: RiskFinding[] }`.
6. **architectureGenerator** (FR-6) — pure assembly + Zod `.parse()` validation of the final `ArchitectureAnalysis`. Throws (typed error) rather than emitting invalid data.

A separate **chat subgraph** (FR-8) is invoked per user question against a *completed* analysis: retrieves relevant components/files (simple keyword + import-graph proximity for M1, no vector DB required yet — pgvector is listed optional/later), then one LLM call constrained to only the retrieved evidence, returning `{ answer: string, citations: {file:string}[] }`.

## 4. Caching (NFR-2)

Key: `sha256(repoUrl + branch + commitSha)`. Store: raw tree fetch, per-file AST extraction results, and the final `ArchitectureAnalysis` JSON. M1 storage: local filesystem cache (`.cache/`) keyed by hash — swappable for PostgreSQL later without changing the node interfaces (cache is a pluggable `CacheStore` interface, not hardwired to disk).

## 5. LLM Adapter (NFR-1)

`packages/core/src/llm/adapter.ts` exposes `generateStructured<T>(prompt, zodSchema): Promise<T>` and `generateText(prompt): Promise<string>`. Concrete providers (OpenAI, Google) implement this interface; graph nodes depend only on the interface, selected via env var at startup.

## 6. Frontend (FR-7)

- `ArchitectureGraph`: React Flow, nodes colored/shaped by `type`, border style by `confidence` (solid=verified, dashed=inferred) per NFR-3.
- `ComponentExplorer`: table/list, filter by type/confidence, search by name/file.
- `RiskDashboard`: grouped by severity, expandable evidence with GitHub blob links (`repoUrl/blob/branch/file#Lline`).
- `Chat`: streams node-by-node progress during analysis (LangGraph streaming) and then supports Q&A against the finished `ArchitectureAnalysis`.

## 7. Milestone-1 Build Order (maps to TASKS.md)

1. Schemas + repoScanner (deterministic, testable against a fixture repo) — no LLM needed to validate.
2. codeStructureAnalyzer (deterministic) — unit tests against fixture files.
3. dependencyAnalyzer + riskInvestigator deterministic checks (FR-5.1–5.4) — fully testable without any LLM key.
4. LLM adapter + architectureDiscovery (first LLM-touching node).
5. architectureGenerator + Zod validation + caching.
6. Chat subgraph.
7. React Flow UI wired to a static JSON fixture first, then to the live `/analyze` stream endpoint.
8. End-to-end run against a real small OSS TS repo; verify DoD items 1–7 from SPEC.md §6.
