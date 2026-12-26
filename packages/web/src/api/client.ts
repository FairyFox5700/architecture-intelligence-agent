// Typed client for the @aia/core HTTP contract (TASKS.md T8.6). Talks to the
// backend started via `pnpm dev:core` (default http://localhost:3030).
import type { ArchitectureAnalysis, ChatAnswer } from "./types";

const BASE_URL = import.meta.env.VITE_API_BASE_URL ?? "http://localhost:3030";

export class ApiError extends Error {}

export async function analyzeRepo(repoUrl: string, branch?: string): Promise<ArchitectureAnalysis> {
  const res = await fetch(`${BASE_URL}/analyze`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ repoUrl, branch }),
  });
  const body = await res.json();
  if (!res.ok) throw new ApiError(body?.error ?? `Request failed with status ${res.status}`);
  return body as ArchitectureAnalysis;
}

export async function askQuestion(question: string, analysis: ArchitectureAnalysis): Promise<ChatAnswer> {
  const res = await fetch(`${BASE_URL}/ask`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ question, analysis }),
  });
  const body = await res.json();
  if (!res.ok) throw new ApiError(body?.error ?? `Request failed with status ${res.status}`);
  return body as ChatAnswer;
}
