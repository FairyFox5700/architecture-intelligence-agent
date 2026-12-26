// TASKS.md T5.2 acceptance tests.
import { describe, it, expect, afterEach } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { FilesystemCacheStore, InMemoryCacheStore, cacheKey } from "./store.js";

describe("cacheKey", () => {
  it("is a stable sha256 hash of repoUrl+branch+commitSha", () => {
    const a = cacheKey("https://github.com/org/repo", "main", "sha1");
    const b = cacheKey("https://github.com/org/repo", "main", "sha1");
    const c = cacheKey("https://github.com/org/repo", "main", "sha2");
    expect(a).toBe(b);
    expect(a).not.toBe(c);
    expect(a).toMatch(/^[a-f0-9]{64}$/);
  });
});

describe("FilesystemCacheStore (T5.2)", () => {
  let dir: string;

  afterEach(async () => {
    if (dir) await rm(dir, { recursive: true, force: true });
  });

  it("returns undefined for a missing key, then returns identical JSON after set", async () => {
    dir = await mkdtemp(path.join(tmpdir(), "aia-cache-"));
    const store = new FilesystemCacheStore({ cacheDir: dir });
    const key = cacheKey("https://github.com/org/repo", "main", "sha1");

    expect(await store.get(key)).toBeUndefined();

    const value = { stats: { componentCount: 2 } };
    await store.set(key, value);

    expect(await store.get(key)).toEqual(value);
  });

  it("a second run against an unchanged commit returns the same cached result", async () => {
    dir = await mkdtemp(path.join(tmpdir(), "aia-cache-"));
    const store = new FilesystemCacheStore({ cacheDir: dir });
    const key = cacheKey("https://github.com/org/repo", "main", "sha-unchanged");
    const analysis = { components: [{ id: "a" }], stats: { componentCount: 1 } };

    await store.set(key, analysis);
    const firstRead = await store.get(key);
    const secondRead = await store.get(key);

    expect(firstRead).toEqual(analysis);
    expect(secondRead).toEqual(firstRead);
  });
});

describe("InMemoryCacheStore", () => {
  it("round-trips values without touching disk", async () => {
    const store = new InMemoryCacheStore();
    await store.set("k", { a: 1 });
    expect(await store.get("k")).toEqual({ a: 1 });
    expect(await store.get("missing")).toBeUndefined();
  });
});
