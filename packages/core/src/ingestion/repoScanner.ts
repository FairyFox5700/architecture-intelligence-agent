// SPEC.md FR-1 Repository Ingestion. Implementation lives in TASKS.md Phase 1
// (T1.1–T1.4). This file defines the stable interface the LangGraph
// "repoScanner" node (PLAN.md §3.1) depends on.
import { Octokit } from "@octokit/rest";

export interface FileMeta {
  path: string;
  role: "source" | "config" | "infra" | "test" | "other";
  sizeBytes: number;
}

export interface RepoScanResult {
  files: FileMeta[];
  entryPoints: string[];
  languages: Record<string, number>;
  commitSha: string;
  branch: string;
}

export interface RepoScanner {
  scan(repoUrl: string, branch?: string): Promise<RepoScanResult>;
}

/** Thrown when GitHub rate-limits the scan (FR-1.5) — never a silent partial result. */
export class RateLimitError extends Error {
  constructor(public readonly resetAt?: Date) {
    super(
      resetAt
        ? `GitHub API rate limit exceeded. Resets at ${resetAt.toISOString()}.`
        : "GitHub API rate limit exceeded.",
    );
    this.name = "RateLimitError";
  }
}

// FR-1.2 — excluded path patterns.
const EXCLUDE_PATTERNS: RegExp[] = [
  /(^|\/)node_modules\//,
  /(^|\/)dist\//,
  /(^|\/)build\//,
  /(^|\/)\.next\//,
  /(^|\/)coverage\//,
  /\.lock$/,
  /\.min\.js$/,
  /(^|\/)\.git\//,
];

export function isExcluded(path: string): boolean {
  return EXCLUDE_PATTERNS.some((re) => re.test(path));
}

// FR-1.3 — file classification by extension/role.
const SOURCE_EXT = [".ts", ".tsx", ".js", ".jsx"];
const CONFIG_PATTERNS = [/(^|\/)package\.json$/, /(^|\/)tsconfig.*\.json$/, /\.config\.[^/]+$/];
const INFRA_PATTERNS = [
  /(^|\/)Dockerfile([.-].*)?$/,
  /(^|\/)docker-compose.*\.ya?ml$/,
  /(^|\/)\.github\/.*\.ya?ml$/,
  /(^|\/)k8s\/.*\.ya?ml$/,
];
const TEST_PATTERNS = [/\.test\.[^/]+$/, /\.spec\.[^/]+$/, /(^|\/)__tests__\//];

export function classifyFile(path: string): FileMeta["role"] {
  if (TEST_PATTERNS.some((re) => re.test(path))) return "test";
  if (INFRA_PATTERNS.some((re) => re.test(path))) return "infra";
  if (CONFIG_PATTERNS.some((re) => re.test(path))) return "config";
  if (SOURCE_EXT.some((ext) => path.endsWith(ext))) return "source";
  return "other";
}

// FR-1.4 — entry point detection.
const COMMON_ENTRY_PATTERNS = [
  /(^|\/)src\/index\.tsx?$/,
  /(^|\/)src\/main\.tsx?$/,
  /(^|\/)server\.tsx?$/,
  /(^|\/)app\.tsx?$/,
  /^index\.tsx?$/,
  /^main\.tsx?$/,
];

export function detectEntryPoints(
  paths: string[],
  packageJson?: { main?: string; exports?: unknown; bin?: Record<string, string> | string },
): string[] {
  const entryPoints = new Set<string>();

  if (packageJson?.main) entryPoints.add(normalize(packageJson.main));

  if (packageJson?.bin) {
    if (typeof packageJson.bin === "string") {
      entryPoints.add(normalize(packageJson.bin));
    } else {
      for (const binPath of Object.values(packageJson.bin)) entryPoints.add(normalize(binPath));
    }
  }

  if (packageJson?.exports) {
    for (const value of extractExportPaths(packageJson.exports)) entryPoints.add(normalize(value));
  }

  for (const path of paths) {
    if (COMMON_ENTRY_PATTERNS.some((re) => re.test(path))) entryPoints.add(path);
  }

  // Only keep entry points that actually exist in the scanned file list.
  const known = new Set(paths);
  return [...entryPoints].filter((p) => known.has(p));
}

function extractExportPaths(exportsField: unknown): string[] {
  const out: string[] = [];
  function walk(value: unknown) {
    if (typeof value === "string") out.push(value);
    else if (value && typeof value === "object") {
      for (const v of Object.values(value as Record<string, unknown>)) walk(v);
    }
  }
  walk(exportsField);
  return out;
}

function normalize(p: string): string {
  return p.replace(/^\.\//, "");
}

function languageFor(path: string): string | undefined {
  const ext = path.includes(".") ? path.slice(path.lastIndexOf(".")) : "";
  switch (ext) {
    case ".ts":
    case ".tsx":
      return "TypeScript";
    case ".js":
    case ".jsx":
    case ".mjs":
    case ".cjs":
      return "JavaScript";
    case ".json":
      return "JSON";
    case ".md":
      return "Markdown";
    case ".yml":
    case ".yaml":
      return "YAML";
    default:
      return undefined;
  }
}

function parseRepoUrl(repoUrl: string): { owner: string; repo: string } {
  const match = repoUrl.match(/github\.com\/([^/]+)\/([^/.]+)(?:\.git)?\/?$/);
  if (!match) throw new Error(`Unrecognized GitHub repo URL: ${repoUrl}`);
  return { owner: match[1], repo: match[2] };
}

export interface GithubRepoScannerOptions {
  token?: string;
  octokit?: Octokit;
}

/** TASKS.md T1.1–T1.4 — GitHub REST API implementation. */
export class GithubRepoScanner implements RepoScanner {
  private readonly octokit: Octokit;
  private lastContext?: { owner: string; repo: string; ref: string; blobShas: Map<string, string> };

  constructor(options: GithubRepoScannerOptions = {}) {
    this.octokit = options.octokit ?? new Octokit({ auth: options.token });
  }

  async scan(repoUrl: string, branch?: string): Promise<RepoScanResult> {
    const { owner, repo } = parseRepoUrl(repoUrl);

    try {
      const repoInfo = await this.octokit.repos.get({ owner, repo });
      const resolvedBranch = branch ?? repoInfo.data.default_branch;

      const branchInfo = await this.octokit.repos.getBranch({ owner, repo, branch: resolvedBranch });
      const commitSha = branchInfo.data.commit.sha;

      const treeResp = await this.octokit.git.getTree({
        owner,
        repo,
        tree_sha: commitSha,
        recursive: "1",
      });

      const paths = (treeResp.data.tree ?? [])
        .filter((e) => e.type === "blob" && typeof e.path === "string")
        .map((e) => e.path as string)
        .filter((p) => !isExcluded(p));

      const files: FileMeta[] = (treeResp.data.tree ?? [])
        .filter((e) => e.type === "blob" && typeof e.path === "string" && !isExcluded(e.path))
        .map((e) => ({
          path: e.path as string,
          role: classifyFile(e.path as string),
          sizeBytes: e.size ?? 0,
        }));

      let packageJson: { main?: string; exports?: unknown; bin?: Record<string, string> | string } | undefined;
      if (paths.includes("package.json")) {
        const content = await this.octokit.repos.getContent({
          owner,
          repo,
          path: "package.json",
          ref: commitSha,
        });
        if (!Array.isArray(content.data) && "content" in content.data && content.data.content) {
          packageJson = JSON.parse(Buffer.from(content.data.content, "base64").toString("utf8"));
        }
      }

      const languages: Record<string, number> = {};
      for (const p of paths) {
        const lang = languageFor(p);
        if (lang) languages[lang] = (languages[lang] ?? 0) + 1;
      }

      const blobShas = new Map<string, string>();
      for (const e of treeResp.data.tree ?? []) {
        if (e.type === "blob" && typeof e.path === "string" && typeof e.sha === "string" && !isExcluded(e.path)) {
          blobShas.set(e.path, e.sha);
        }
      }
      this.lastContext = { owner, repo, ref: commitSha, blobShas };

      return {
        files,
        entryPoints: detectEntryPoints(paths, packageJson),
        languages,
        commitSha,
        branch: resolvedBranch,
      };
    } catch (err) {
      const status = (err as { status?: number })?.status;
      if (status === 403 || status === 429) {
        const headers = (err as { response?: { headers?: Record<string, string> } })?.response?.headers;
        const resetHeader = headers?.["x-ratelimit-reset"];
        const resetAt = resetHeader ? new Date(Number(resetHeader) * 1000) : undefined;
        throw new RateLimitError(resetAt);
      }
      throw err;
    }
  }

  /** Fetches raw file contents for the given paths from the most recent
   *  scan() call — used by codeStructureAnalyzer (FR-2), which needs source
   *  text rather than just tree metadata. */
  async fetchFileContents(paths: string[]): Promise<{ path: string; content: string }[]> {
    if (!this.lastContext) throw new Error("fetchFileContents called before scan()");
    const { owner, repo, blobShas } = this.lastContext;

    const results: { path: string; content: string }[] = [];
    for (const p of paths) {
      const sha = blobShas.get(p);
      if (!sha) continue;
      const blob = await this.octokit.git.getBlob({ owner, repo, file_sha: sha });
      const content =
        blob.data.encoding === "base64"
          ? Buffer.from(blob.data.content, "base64").toString("utf8")
          : blob.data.content;
      results.push({ path: p, content });
    }
    return results;
  }
}

/** Retained for callers that haven't wired a GitHub token yet. */
export class NotImplementedRepoScanner implements RepoScanner {
  async scan(): Promise<RepoScanResult> {
    throw new Error("RepoScanner not implemented yet (see TASKS.md Phase 1)");
  }
}
