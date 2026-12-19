// Provider-independent LLM adapter (SPEC.md NFR-1). Graph nodes depend only on
// this interface — see TASKS.md T4.1. Concrete providers implement it.
import type { ZodType } from "zod";

export interface LlmAdapter {
  generateStructured<T>(prompt: string, schema: ZodType<T>): Promise<T>;
  generateText(prompt: string): Promise<string>;
}

/** TASKS.md T4.1 — not yet implemented. */
export class NotImplementedLlmAdapter implements LlmAdapter {
  async generateStructured<T>(): Promise<T> {
    throw new Error("LlmAdapter not configured yet (see TASKS.md T4.1)");
  }
  async generateText(): Promise<string> {
    throw new Error("LlmAdapter not configured yet (see TASKS.md T4.1)");
  }
}
