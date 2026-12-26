// SPEC.md FR-3 Architecture Discovery. TASKS.md T4.2 (deterministic grouping)
// + T4.3 (LLM batched classification for ungrouped files, constrained via
// Zod so it can never invent a sourceFile not present in the input).
import { z } from "zod";
import { ComponentType, type Component } from "../schemas/architecture.js";
import { NotImplementedLlmAdapter, type LlmAdapter } from "../llm/adapter.js";

export interface DiscoveryFile {
  path: string;
  role: "source" | "config" | "infra" | "test" | "other";
}

const TYPE_KEYWORDS: [RegExp, Component["type"]][] = [
  [/(^|\/)(db|database|data|repo|repository|storage)(\/|$)/i, "database"],
  [/(^|\/)(cache|redis)(\/|$)/i, "cache"],
  [/(^|\/)(queue|worker|jobs?)(\/|$)/i, "worker"],
  [/(^|\/)(client|sdk|external)(\/|$)/i, "external-api"],
  [/(^|\/)(lib|libs|utils?|shared|common)(\/|$)/i, "library"],
  [/(^|\/)(api|server|app|routes?|controllers?)(\/|$)/i, "application"],
];

function inferTypeFromGroupId(groupId: string): Component["type"] {
  for (const [re, type] of TYPE_KEYWORDS) if (re.test(groupId)) return type;
  return "service";
}

function titleCase(name: string): string {
  return name
    .split(/[-_/]/)
    .filter(Boolean)
    .map((part) => part[0].toUpperCase() + part.slice(1))
    .join(" ");
}

/** FR-3.1 first half (T4.2) — deterministic signals only, no LLM. */
export function deterministicGroup(files: DiscoveryFile[]): {
  groups: Map<string, string[]>;
  ungrouped: string[];
} {
  const groups = new Map<string, string[]>();
  const ungrouped: string[] = [];

  for (const file of files) {
    if (file.role !== "source") continue;
    const path = file.path;

    const workspaceMatch = path.match(/^packages\/([^/]+)\//);
    const srcMatch = path.match(/^src\/([^/]+)\//);
    const nestModuleMatch = path.match(/^src\/([^/]+)\.module\.tsx?$/);

    let groupId: string | undefined;
    if (workspaceMatch) groupId = `packages/${workspaceMatch[1]}`;
    else if (nestModuleMatch) groupId = `src/${nestModuleMatch[1]}`;
    else if (srcMatch) groupId = `src/${srcMatch[1]}`;

    if (groupId) {
      if (!groups.has(groupId)) groups.set(groupId, []);
      groups.get(groupId)!.push(path);
    } else {
      ungrouped.push(path);
    }
  }

  return { groups, ungrouped };
}

function componentsFromDeterministicGroups(groups: Map<string, string[]>): Component[] {
  return [...groups.entries()].map(([groupId, sourceFiles]) => ({
    id: groupId,
    name: titleCase(groupId.split("/").pop() ?? groupId),
    type: inferTypeFromGroupId(groupId),
    description: `Files grouped deterministically under ${groupId}.`,
    sourceFiles,
    confidence: "verified" as const,
  }));
}

function buildLlmProposalSchema(allowedFiles: string[]) {
  const allowed = new Set(allowedFiles);
  return z.object({
    components: z.array(
      z.object({
        id: z.string(),
        name: z.string(),
        type: ComponentType,
        description: z.string(),
        sourceFiles: z
          .array(z.string())
          .min(1)
          .refine((files) => files.every((f) => allowed.has(f)), {
            message: "LLM response referenced a sourceFile that was not in the provided file list",
          }),
      }),
    ),
  });
}

export function buildDiscoveryPrompt(ungroupedFiles: string[]): string {
  return [
    "You are grouping source files into architectural components.",
    "You must ONLY use files from the list below — never invent a file path.",
    "Every component must reference at least one file from this exact list:",
    JSON.stringify(ungroupedFiles),
    "Respond with JSON matching the requested schema: an array of components",
    "each with id, name, type, description, and sourceFiles (a subset of the list above).",
  ].join("\n");
}

/**
 * Deterministic fallback for ungrouped files when no LLM provider is
 * configured (NFR-1 graceful degradation) — groups remaining files by their
 * top-level directory (or "root" for files with no directory) so the
 * pipeline still produces a usable result without an API key. Still a
 * purely deterministic signal, so these stay "verified".
 */
function heuristicGroupRemaining(ungrouped: string[]): Component[] {
  const byTopDir = new Map<string, string[]>();
  for (const file of ungrouped) {
    const topDir = file.includes("/") ? file.slice(0, file.indexOf("/")) : "root";
    if (!byTopDir.has(topDir)) byTopDir.set(topDir, []);
    byTopDir.get(topDir)!.push(file);
  }
  return [...byTopDir.entries()].map(([dir, sourceFiles]) => ({
    id: dir === "root" ? "root" : dir,
    name: titleCase(dir),
    type: inferTypeFromGroupId(dir),
    description: `Files grouped by top-level location "${dir}" (no LLM provider configured).`,
    sourceFiles,
    confidence: "verified" as const,
  }));
}

/**
 * FR-3.1 full flow: deterministic grouping first, then — only for files that
 * didn't match any deterministic signal — a single batched LLM call
 * constrained to the exact file list (T4.3). If every file is deterministically
 * grouped, the LLM is never called (keeps the pipeline runnable without a key).
 * If no LLM provider is configured at all, remaining files fall back to a
 * deterministic top-level-directory grouping instead of failing the whole run.
 */
export async function discoverComponents(
  files: DiscoveryFile[],
  llm: LlmAdapter,
): Promise<Component[]> {
  const { groups, ungrouped } = deterministicGroup(files);
  const verified = componentsFromDeterministicGroups(groups);

  if (ungrouped.length === 0) return verified;

  if (llm instanceof NotImplementedLlmAdapter) {
    return [...verified, ...heuristicGroupRemaining(ungrouped)];
  }

  const schema = buildLlmProposalSchema(ungrouped);
  const prompt = buildDiscoveryPrompt(ungrouped);
  const proposal = await llm.generateStructured(prompt, schema);

  const inferred: Component[] = proposal.components.map((c) => ({
    ...c,
    confidence: "inferred" as const,
  }));

  return [...verified, ...inferred];
}
