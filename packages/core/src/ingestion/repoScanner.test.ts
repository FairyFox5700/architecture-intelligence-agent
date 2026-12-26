// TASKS.md T1.1–T1.4 acceptance tests. Uses a mocked Octokit so tests are
// deterministic and don't depend on live GitHub API access.
import { describe, it, expect, vi } from "vitest";
import {
  GithubRepoScanner,
  classifyFile,
  isExcluded,
  detectEntryPoints,
  RateLimitError,
} from "./repoScanner.js";

function buildFakeOctokit(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    repos: {
      get: vi.fn().mockResolvedValue({ data: { default_branch: "main" } }),
      getBranch: vi.fn().mockResolvedValue({ data: { commit: { sha: "sha123" } } }),
      getContent: vi.fn().mockResolvedValue({
        data: {
          content: Buffer.from(JSON.stringify({ main: "src/index.ts" })).toString("base64"),
        },
      }),
      ...((overrides.repos as object) ?? {}),
    },
    git: {
      getTree: vi.fn().mockResolvedValue({
        data: {
          truncated: false,
          tree: [
            { path: "package.json", type: "blob", size: 100 },
            { path: "src/index.ts", type: "blob", size: 200 },
            { path: "src/util.ts", type: "blob", size: 150 },
            { path: "node_modules/foo/index.js", type: "blob", size: 50 },
            { path: "dist/bundle.js", type: "blob", size: 300 },
            { path: "src/util.test.ts", type: "blob", size: 80 },
            { path: "Dockerfile", type: "blob", size: 40 },
          ],
        },
      }),
      ...((overrides.git as object) ?? {}),
    },
  };
}

describe("isExcluded (FR-1.2)", () => {
  it("excludes node_modules, dist, build, lockfiles, minified assets, .git", () => {
    expect(isExcluded("node_modules/foo/index.js")).toBe(true);
    expect(isExcluded("dist/bundle.js")).toBe(true);
    expect(isExcluded("build/out.js")).toBe(true);
    expect(isExcluded("yarn.lock")).toBe(true);
    expect(isExcluded("vendor.min.js")).toBe(true);
    expect(isExcluded(".git/HEAD")).toBe(true);
    expect(isExcluded("src/index.ts")).toBe(false);
  });
});

describe("classifyFile (FR-1.3)", () => {
  it("tags source/config/infra/test/other roles correctly", () => {
    expect(classifyFile("src/index.ts")).toBe("source");
    expect(classifyFile("package.json")).toBe("config");
    expect(classifyFile("tsconfig.json")).toBe("config");
    expect(classifyFile("vite.config.ts")).toBe("config");
    expect(classifyFile("Dockerfile")).toBe("infra");
    expect(classifyFile(".github/workflows/ci.yml")).toBe("infra");
    expect(classifyFile("src/util.test.ts")).toBe("test");
    expect(classifyFile("__tests__/foo.ts")).toBe("test");
    expect(classifyFile("README.md")).toBe("other");
  });
});

describe("detectEntryPoints (FR-1.4)", () => {
  it("detects package.json#main, bin, exports, and common patterns", () => {
    const paths = ["src/index.ts", "src/main.ts", "server.ts", "cli.ts", "README.md"];
    const entries = detectEntryPoints(paths, {
      main: "src/index.ts",
      bin: { "my-cli": "cli.ts" },
    });
    expect(entries).toContain("src/index.ts");
    expect(entries).toContain("cli.ts");
    expect(entries).toContain("src/main.ts");
    expect(entries).toContain("server.ts");
  });

  it("only returns entries that exist in the scanned file list", () => {
    const entries = detectEntryPoints(["src/util.ts"], { main: "src/index.ts" });
    expect(entries).toEqual([]);
  });
});

describe("GithubRepoScanner (T1.1) against a real small public repo shape", () => {
  it("returns correct file count, excludes junk, resolves branch/commit, detects entry point", async () => {
    const octokit = buildFakeOctokit();
    const scanner = new GithubRepoScanner({ octokit: octokit as never });

    const result = await scanner.scan("https://github.com/example/sample-app");

    // 7 tree entries minus node_modules + dist = 5 surfaced files.
    expect(result.files).toHaveLength(5);
    expect(result.files.map((f) => f.path)).not.toContain("node_modules/foo/index.js");
    expect(result.files.map((f) => f.path)).not.toContain("dist/bundle.js");
    expect(result.branch).toBe("main");
    expect(result.commitSha).toBe("sha123");
    expect(result.entryPoints).toContain("src/index.ts");
    expect(result.languages.TypeScript).toBe(3);
  });

  it("respects an explicit branch override", async () => {
    const octokit = buildFakeOctokit();
    const scanner = new GithubRepoScanner({ octokit: octokit as never });
    const result = await scanner.scan("https://github.com/example/sample-app", "develop");
    expect(octokit.repos.getBranch).toHaveBeenCalledWith(
      expect.objectContaining({ branch: "develop" }),
    );
    expect(result.branch).toBe("develop");
  });
});

describe("GithubRepoScanner.fetchFileContents", () => {
  it("fetches raw content for requested paths using blob shas from the last scan", async () => {
    const octokit = buildFakeOctokit() as Record<string, Record<string, unknown>>;
    octokit.git.getBlob = vi.fn().mockResolvedValue({
      data: { content: Buffer.from("export const x = 1;").toString("base64"), encoding: "base64" },
    });
    // Attach sha to tree entries so fetchFileContents can resolve blobs.
    octokit.git.getTree = vi.fn().mockResolvedValue({
      data: {
        tree: [
          { path: "src/index.ts", type: "blob", size: 200, sha: "blobsha1" },
        ],
      },
    });
    const scanner = new GithubRepoScanner({ octokit: octokit as never });
    await scanner.scan("https://github.com/example/sample-app");

    const contents = await scanner.fetchFileContents(["src/index.ts"]);
    expect(contents).toEqual([{ path: "src/index.ts", content: "export const x = 1;" }]);
  });
});

describe("GithubRepoScanner rate-limit handling (FR-1.5, T1.4)", () => {
  it("surfaces a typed RateLimitError instead of a silent partial result on a 403", async () => {
    const resetEpoch = Math.floor(Date.now() / 1000) + 60;
    const octokit = buildFakeOctokit({
      repos: {
        get: vi.fn().mockRejectedValue(
          Object.assign(new Error("rate limited"), {
            status: 403,
            response: { headers: { "x-ratelimit-reset": String(resetEpoch) } },
          }),
        ),
      },
    });
    const scanner = new GithubRepoScanner({ octokit: octokit as never });

    await expect(scanner.scan("https://github.com/example/sample-app")).rejects.toBeInstanceOf(
      RateLimitError,
    );
  });
});
