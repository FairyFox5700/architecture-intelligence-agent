# TASKS — Milestone 1 Implementation Checklist

Each task cites the SPEC.md requirement(s) it satisfies. Work top-to-bottom per PLAN.md §7 build order. Check a task only when its acceptance criteria are demonstrably met (test passes / output inspected), not just "code written".

## Phase 0 — Scaffold
- [ ] T0.1 — pnpm workspace root (`package.json`, `pnpm-workspace.yaml`), TypeScript base config, ESLint/Prettier. *(infra, no FR)*
- [ ] T0.2 — `packages/core/src/schemas/architecture.ts`: Zod schemas per PLAN.md §2. Acceptance: schema compiles; a hand-written valid fixture JSON passes `.parse()`, an invalid one throws.

## Phase 1 — Repository Ingestion (FR-1)
- [ ] T1.1 — GitHub client: fetch recursive tree + default branch resolution + commit SHA. Acceptance: against a real small public repo, returns correct file count (spot-checked).
- [ ] T1.2 — Exclusion filter (FR-1.2) + file classifier (FR-1.3). Acceptance: unit test with a fixture tree asserts `node_modules/**` etc. excluded and roles correctly tagged.
- [ ] T1.3 — Entry point detection (FR-1.4). Acceptance: unit test against a fixture `package.json` + `src/index.ts` layout.
- [ ] T1.4 — Rate-limit handling: conditional requests, backoff, typed `RateLimitError`. Acceptance: unit test simulates a 403 rate-limit response and asserts the typed error surfaces (no silent partial result).

## Phase 2 — Static Code Analysis (FR-2) — deterministic, no LLM
- [ ] T2.1 — ts-morph project loader over fetched files (in-memory, no disk checkout required — fetch raw file contents via GitHub contents API).
- [ ] T2.2 — Import extraction + resolution to file graph (FR-2.3). Acceptance: fixture with 3 files and known import edges produces exactly those edges.
- [ ] T2.3 — Export symbol extraction (classes/functions/interfaces/types).
- [ ] T2.4 — Route detection for Express/Fastify/Nest/Next patterns (FR-2.2). Acceptance: one fixture per framework, each yields the expected route list.
- [ ] T2.5 — Integration detection via import allow-list (FR-2.4). Acceptance: fixture importing `pg` and `ioredis` yields two integration hits with correct package names as evidence.
- [ ] Lint rule / code-review check: no file under `analysis/` imports `llm/` (enforces FR-2.1 "no LLM used here").

## Phase 3 — Dependency Analysis & Deterministic Risk (FR-4, FR-5.1–5.4)
- [ ] T3.1 — Component-level graph rollup from file graph (FR-4.1).
- [ ] T3.2 — Cycle detection (Tarjan's SCC) (FR-4.2). Acceptance: fixture graph with a known 2-node cycle is detected with correct evidence edges.
- [ ] T3.3 — Coupling score computation (FR-4.3).
- [ ] T3.4 — Risk checks FR-5.1 (cycles → high), FR-5.2 (coupling threshold → medium), FR-5.3 (SPOF on db/cache/queue → high), FR-5.4 (multi-module direct DB access → medium). Acceptance: one fixture per risk type triggers exactly that risk and no false positives on a clean fixture.

## Phase 4 — LLM Adapter & Architecture Discovery (FR-3, NFR-1)
- [ ] T4.1 — `LlmAdapter` interface + OpenAI implementation (Google implementation stubbed/optional for M1).
- [ ] T4.2 — Deterministic component grouping (workspaces/top-level `src/<name>` folders/Nest modules) before any LLM call (FR-3.1 first half).
- [ ] T4.3 — LLM batched classification call for ungrouped files, constrained via structured output (Zod schema) to only name/type/description — never invents files (FR-3.1 second half, FR-3.2). Acceptance: prompt + schema reviewed; a test with a mocked LLM response validates `.parse()` rejects a response inventing a sourceFile not in the input list.

## Phase 5 — Architecture Generation, Caching (FR-6, NFR-2)
- [ ] T5.1 — Assemble `ArchitectureAnalysis`, validate with Zod, throw typed error on failure (FR-6.1).
- [ ] T5.2 — `CacheStore` interface + filesystem implementation keyed by `sha256(repoUrl+branch+commitSha)` (NFR-2). Acceptance: second run against an unchanged commit skips ingestion/analysis/LLM calls (demonstrated via log/timestamps) and returns identical JSON.
- [ ] T5.3 — LangGraph.js wiring of all 6 nodes into one graph with state typed per PLAN.md §3; expose a streaming `/analyze` endpoint.

## Phase 6 — Risk Investigator LLM pass (FR-5.5)
- [ ] T6.1 — Feed component+dependency graph (not raw source) to LLM for layering-violation/duplicate-implementation heuristics; every finding must cite `sourceFiles` already present in input (reject/filter findings that cite unknown files).

## Phase 7 — Conversational Exploration (FR-8)
- [ ] T7.1 — Retrieval: keyword match over component descriptions/file paths + 1-hop import-graph proximity (no vector DB required for M1).
- [ ] T7.2 — Chat subgraph: single LLM call constrained to retrieved evidence; must return `citations`; if retrieval is empty, respond with an explicit "cannot verify" message (FR-8.3). Acceptance: test the 5 example questions from the brief against a known fixture repo, each returns a non-empty citation list or the explicit fallback.

## Phase 8 — Frontend (FR-7)
- [ ] T8.1 — Repo URL submission form (+ branch/focus optional fields).
- [ ] T8.2 — `ArchitectureGraph` (React Flow) rendering from a static fixture JSON first.
- [ ] T8.3 — `ComponentExplorer` list/filter view.
- [ ] T8.4 — `RiskDashboard` grouped by severity with evidence → GitHub blob links.
- [ ] T8.5 — `Chat` panel wired to `/ask` endpoint, rendering citations as links.
- [ ] T8.6 — Wire all of the above to the live backend stream instead of the static fixture.

## Phase 9 — Evaluation (Definition of Done)
- [ ] T9.1 — Run full pipeline end-to-end against a real small OSS TS/Node repo (e.g. a sample Express+Postgres+Redis app). Manually verify each SPEC.md §6 DoD item 1–7.
- [ ] T9.2 — Record known false positives/negatives from risk detection for future tuning.
