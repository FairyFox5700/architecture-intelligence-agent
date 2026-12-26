// Pluggable cache (SPEC.md NFR-2). Keyed by sha256(repoUrl + branch + commitSha).
// Filesystem implementation for Milestone 1 — TASKS.md T5.2.
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

export interface CacheStore {
  get<T>(key: string): Promise<T | undefined>;
  set<T>(key: string, value: T): Promise<void>;
}

export function cacheKey(repoUrl: string, branch: string, commitSha: string): string {
  return createHash("sha256").update(`${repoUrl}::${branch}::${commitSha}`).digest("hex");
}

export interface FilesystemCacheStoreOptions {
  cacheDir?: string; // defaults to "<cwd>/.cache"
}

/** TASKS.md T5.2 — second run against an unchanged commit must skip
 *  ingestion/analysis/LLM calls and return identical JSON; swappable for a
 *  PostgreSQL-backed CacheStore later without touching node interfaces. */
export class FilesystemCacheStore implements CacheStore {
  private readonly cacheDir: string;

  constructor(options: FilesystemCacheStoreOptions = {}) {
    this.cacheDir = options.cacheDir ?? path.join(process.cwd(), ".cache");
  }

  private fileFor(key: string): string {
    return path.join(this.cacheDir, `${key}.json`);
  }

  async get<T>(key: string): Promise<T | undefined> {
    try {
      const raw = await readFile(this.fileFor(key), "utf8");
      return JSON.parse(raw) as T;
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "ENOENT") return undefined;
      throw err;
    }
  }

  async set<T>(key: string, value: T): Promise<void> {
    await mkdir(this.cacheDir, { recursive: true });
    await writeFile(this.fileFor(key), JSON.stringify(value), "utf8");
  }
}

/** In-memory cache for tests and short-lived server processes that don't need
 *  cache to survive a restart. */
export class InMemoryCacheStore implements CacheStore {
  private readonly store = new Map<string, unknown>();

  async get<T>(key: string): Promise<T | undefined> {
    return this.store.get(key) as T | undefined;
  }

  async set<T>(key: string, value: T): Promise<void> {
    this.store.set(key, value);
  }
}
