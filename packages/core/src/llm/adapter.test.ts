// TASKS.md T4.1 acceptance tests — mocked fetch so no live network/API key
// is required to validate the adapter contract.
import { describe, it, expect, vi } from "vitest";
import { z } from "zod";
import { OpenAiLlmAdapter, NotImplementedLlmAdapter, createLlmAdapter } from "./adapter.js";

describe("OpenAiLlmAdapter", () => {
  it("parses a structured response against the given Zod schema", async () => {
    const schema = z.object({ greeting: z.string() });
    const fetchImpl = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        choices: [{ message: { content: JSON.stringify({ greeting: "hello" }) } }],
      }),
    });
    const adapter = new OpenAiLlmAdapter({ apiKey: "test-key", fetchImpl: fetchImpl as never });

    const result = await adapter.generateStructured("say hello", schema);
    expect(result).toEqual({ greeting: "hello" });
    expect(fetchImpl).toHaveBeenCalledWith(
      expect.stringContaining("/chat/completions"),
      expect.objectContaining({ method: "POST" }),
    );
  });

  it("throws if the provider response fails local schema re-validation", async () => {
    const schema = z.object({ greeting: z.string() });
    const fetchImpl = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        choices: [{ message: { content: JSON.stringify({ greeting: 123 }) } }],
      }),
    });
    const adapter = new OpenAiLlmAdapter({ apiKey: "test-key", fetchImpl: fetchImpl as never });

    await expect(adapter.generateStructured("say hello", schema)).rejects.toThrow();
  });

  it("throws a clear error on a non-OK HTTP response", async () => {
    const fetchImpl = vi.fn().mockResolvedValue({ ok: false, status: 500, text: async () => "boom" });
    const adapter = new OpenAiLlmAdapter({ apiKey: "test-key", fetchImpl: fetchImpl as never });

    await expect(adapter.generateText("hi")).rejects.toThrow(/500/);
  });
});

describe("createLlmAdapter (NFR-1 provider selection)", () => {
  it("returns NotImplementedLlmAdapter when no API key is configured", () => {
    const adapter = createLlmAdapter({});
    expect(adapter).toBeInstanceOf(NotImplementedLlmAdapter);
  });

  it("returns an OpenAiLlmAdapter when OPENAI_API_KEY is set", () => {
    const adapter = createLlmAdapter({ OPENAI_API_KEY: "sk-test" } as NodeJS.ProcessEnv);
    expect(adapter).toBeInstanceOf(OpenAiLlmAdapter);
  });
});
