# SPEC — Architecture Intelligence Agent (Milestone 1)

Status: **FROZEN for Milestone 1**. Any change here requires a version bump and a note in CHANGELOG at the bottom of this file. Code must not implement behavior that isn't specified here — if an implementer needs something not covered, the spec is updated first, then the code.

## 1. Scope (Milestone 1 only)

- Target repositories: **public GitHub repos, TypeScript/JavaScript (Node.js) only**.
- Out of scope for M1 (tracked for later milestones): Python, Java, C#/.NET, monorepos with mixed languages, Azure infra discovery, private repos, authentication beyond a GitHub PAT for rate-limit headroom.

## 2. User Story

As a software engineer joining an unfamiliar TypeScript/Node.js project, I provide a GitHub repository URL and receive an automatically generated architecture map (components, dependencies, risks) plus a conversational interface to ask questions about the codebase, with every answer citing source files.

## 3. Inputs

| Field | Type | Required | Notes |
|---|---|---|---|
| `repoUrl` | string (GitHub URL) | yes | e.g. `https://github.com/org/repo` |
| `branch` | string | no | defaults to repo's default branch |
| `focus` | enum: `backend`\|`frontend`\|`infrastructure`\|`security`\|`performance`\|`all` | no | defaults to `all` |

## 4. Functional Requirements

### FR-1 Repository Ingestion
- FR-1.1: Fetch the full git tree for the given branch via GitHub REST API (`git/trees?recursive=1`).
- FR-1.2: Exclude paths matching: `node_modules/**`, `dist/**`, `build/**`, `.next/**`, `coverage/**`, `*.lock`, `*.min.js`, `.git/**`.
- FR-1.3: Classify each remaining file by extension/role: source (`.ts`,`.tsx`,`.js`,`.jsx`), config (`package.json`, `tsconfig*.json`, `*.config.*`), infra (`Dockerfile`, `docker-compose*.yml`, `*.yaml` under `.github/` or `k8s/`), test (`*.test.*`, `*.spec.*`, `__tests__/**`).
- FR-1.4: Detect entry points: `package.json#main`/`#exports`, files referenced by `bin`, common patterns (`src/index.ts`, `src/main.ts`, `server.ts`, `app.ts`).
- FR-1.5: Must respect GitHub API rate limits: use conditional requests + exponential backoff; fail with a typed, user-facing error when rate-limited (no silent partial scans).

### FR-2 Static Code Analysis (deterministic — no LLM)
- FR-2.1: Parse every source file with an AST parser (ts-morph or TypeScript compiler API). LLM is NOT used for this step.
- FR-2.2: Extract per file: imports (with resolved relative/package targets), exported symbols (classes, functions, interfaces, types), and HTTP route definitions when recognizable framework patterns are present (Express `app.get/post/...`, Fastify, Nest `@Controller`/`@Get` decorators, Next.js API routes under `pages/api`/`app/**/route.ts`).
- FR-2.3: Build a file-level import graph (nodes = files, edges = import relationships) as the ground truth for FR-4.
- FR-2.4: Detect database/cache/queue client usage via known package imports (allow-list: `pg`, `mysql2`, `mongodb`, `mongoose`, `prisma`/`@prisma/client`, `typeorm`, `redis`/`ioredis`, `amqplib`, `kafkajs`, `bullmq`). Flag as "external integration" with the package name as evidence.

### FR-3 Architecture Discovery (LLM-assisted, evidence-constrained)
- FR-3.1: Group files into **components** using deterministic signals first (package.json workspaces/directories, top-level `src/<name>/` folders, Nest modules), then use the LLM only to assign a human-readable name, type (`application`|`service`|`database`|`cache`|`queue`|`worker`|`external-api`|`library`), and one-sentence responsibility — constrained to the file list it's given (no inventing components with zero source files).
- FR-3.2: Every component must list: `id`, `name`, `type`, `description`, `sourceFiles: string[]` (non-empty), `confidence: "verified" | "inferred"`.
  - `verified`: derived purely from FR-1/FR-2 deterministic signals (e.g., a package.json workspace).
  - `inferred`: LLM assigned grouping/naming beyond deterministic signals.

### FR-4 Dependency Analysis (deterministic)
- FR-4.1: Roll the file-level import graph (FR-2.3) up to a component-level dependency graph: an edge `A -> B` exists if any file in A imports any file in B.
- FR-4.2: Detect cycles in the component graph (standard graph cycle detection — e.g. Tarjan's SCC). Every cycle found is a candidate risk (see FR-5), with the exact file-level edges forming it as evidence.
- FR-4.3: Compute a coupling score per component = (incoming edges + outgoing edges) / total components, exposed in the output for UI sorting/highlighting.

### FR-5 Risk Detection
Deterministic checks (must run even with zero LLM calls):
- FR-5.1 Circular dependency: from FR-4.2. Severity `high`.
- FR-5.2 High coupling: component coupling score above a configurable threshold (default top 10% or score > 0.3). Severity `medium`.
- FR-5.3 Single point of failure: a database/cache/queue component (FR-2.4) with incoming edges from ≥ N components (default N=3) and no redundant component of the same type. Severity `high`.
- FR-5.4 Direct multi-module DB access: ≥2 components directly import the same DB client package instead of going through one data-access component. Severity `medium`.

LLM-assisted checks (must cite the deterministic evidence above, cannot introduce new unverified claims):
- FR-5.5 Layering violations and duplicate-implementation heuristics, produced by giving the LLM the component graph + file lists and asking it to flag anomalies; every finding must reference `sourceFiles`.

- FR-5.6: Every risk finding has: `id`, `severity: "high"|"medium"|"low"`, `title`, `description`, `evidence: {file: string, line?: number}[]`, `confidence: "verified"|"inferred"`.

### FR-6 Output Schema
- FR-6.1: The full analysis result is a single JSON document validated against a Zod schema (see PLAN.md §Schemas) containing: `repository`, `components[]`, `dependencies[]` (edges), `risks[]`, `stats` (`componentCount`, `dependencyCount`, `riskCount`).
- FR-6.2: This JSON is the only contract between backend and frontend — the UI never re-derives architecture facts itself.

### FR-7 Generative UI
- FR-7.1: Render `components[]`/`dependencies[]` as an interactive graph (pan/zoom/select node → show detail panel).
- FR-7.2: Component explorer: searchable/filterable list view mirroring the graph.
- FR-7.3: Risk dashboard: list grouped by severity, each item expandable to show evidence file links.
- FR-7.4: Clicking an evidence file reference shows the file path (deep link to GitHub blob URL for M1; in-app code viewer is a later milestone).

### FR-8 Conversational Exploration
- FR-8.1: Chat interface accepts natural-language questions about the analyzed repo.
- FR-8.2: Answers are generated via retrieval over the stored architecture JSON + relevant source file snippets (not the whole repo blindly stuffed into context).
- FR-8.3: Every answer must include a `citations: {file: string}[]` field rendered as clickable source links. If no supporting evidence is retrieved, the agent must say it cannot verify the answer rather than speculate.

## 5. Non-functional Requirements
- NFR-1: Analysis pipeline logic (FR-1–FR-5) must be LLM-provider-independent (swap OpenAI/Anthropic/Google behind one adapter interface).
- NFR-2: Repo scans are cached by `(repoUrl, branch, headCommitSha)`; re-running on an unchanged commit must not re-run static analysis or LLM calls (FR-constraint, supports "incremental analysis").
- NFR-3: All architecture/risk entities carry a `confidence` field; the UI must visually distinguish `verified` vs `inferred`.
- NFR-4: End-to-end analysis of a repo with ≤300 source files completes in under 2 minutes on a cold cache.

## 6. Definition of Done (Milestone 1)
1. Submit a public TS/Node GitHub repo URL → get a repository overview (languages, entry points, file counts).
2. Automatically discovered component inventory with `verified`/`inferred` tagging.
3. Interactive architecture graph (React Flow) rendered from the output JSON.
4. Dependency explorer with coupling scores.
5. At least the 4 deterministic risk checks (FR-5.1–5.4) implemented and demonstrable against a repo that exhibits them.
6. Conversational Q&A with citations for at least the 5 example questions in the original brief.
7. Re-analyzing the same commit is a cache hit (NFR-2 demonstrated, e.g., via log output / timing).

## 7. Non-goals (explicitly deferred)
- Multi-language support, private repos, in-app code viewer with syntax highlighting, Azure infra graphing, team/multi-user accounts, auth.

---
## Changelog
- v1.0 (2026-11-23): Initial frozen spec for Milestone 1, scoped to TS/Node public repos.
