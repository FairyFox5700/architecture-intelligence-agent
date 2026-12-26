// Provider-independent LLM adapter (SPEC.md NFR-1). Graph nodes depend only on
// this interface — see TASKS.md T4.1. Concrete providers implement it.
import type { ZodType } from "zod";
import { zodToJsonSchema } from "zod-to-json-schema";

export interface LlmAdapter {
  generateStructured<T>(prompt: string, schema: ZodType<T>): Promise<T>;
  generateText(prompt: string): Promise<string>;
}

/** Used when no provider is configured — graph nodes must handle this by
 *  skipping the LLM-touching step rather than crashing (e.g. when
 *  deterministic grouping already covers every file, FR-3.1). */
export class NotImplementedLlmAdapter implements LlmAdapter {
  async generateStructured<T>(): Promise<T> {
    throw new Error("LlmAdapter not configured yet (see TASKS.md T4.1)");
  }
  async generateText(): Promise<string> {
    throw new Error("LlmAdapter not configured yet (see TASKS.md T4.1)");
  }
}

export interface OpenAiLlmAdapterOptions {
  apiKey: string;
  model?: string;
  baseUrl?: string;
  fetchImpl?: typeof fetch;
}

/** TASKS.md T4.1 — OpenAI implementation via the Chat Completions API using
 *  structured-output JSON schema enforcement. No SDK dependency — plain fetch
 *  keeps NFR-1 (provider-independence) honest: swapping providers only means
 *  writing another small adapter class. */
export class OpenAiLlmAdapter implements LlmAdapter {
  private readonly apiKey: string;
  private readonly model: string;
  private readonly baseUrl: string;
  private readonly fetchImpl: typeof fetch;

  constructor(options: OpenAiLlmAdapterOptions) {
    this.apiKey = options.apiKey;
    this.model = options.model ?? "gpt-4o-mini";
    this.baseUrl = options.baseUrl ?? "https://api.openai.com/v1";
    this.fetchImpl = options.fetchImpl ?? fetch;
  }

  async generateStructured<T>(prompt: string, schema: ZodType<T>): Promise<T> {
    const jsonSchema = zodToJsonSchema(schema, "response");
    const response = await this.fetchImpl(`${this.baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify({
        model: this.model,
        messages: [{ role: "user", content: prompt }],
        response_format: {
          type: "json_schema",
          json_schema: {
            name: "response",
            schema: jsonSchema.definitions?.response ?? jsonSchema,
            strict: true,
          },
        },
      }),
    });

    if (!response.ok) {
      throw new Error(`OpenAI request failed: ${response.status} ${await response.text()}`);
    }

    const body = (await response.json()) as {
      choices: { message: { content: string } }[];
    };
    const raw = JSON.parse(body.choices[0].message.content);
    return schema.parse(raw); // re-validated locally — never trust the provider blindly.
  }

  async generateText(prompt: string): Promise<string> {
    const response = await this.fetchImpl(`${this.baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify({
        model: this.model,
        messages: [{ role: "user", content: prompt }],
      }),
    });

    if (!response.ok) {
      throw new Error(`OpenAI request failed: ${response.status} ${await response.text()}`);
    }

    const body = (await response.json()) as {
      choices: { message: { content: string } }[];
    };
    return body.choices[0].message.content;
  }
}

/** Selects a provider by env var (NFR-1) — defaults to the not-configured
 *  adapter so the pipeline still runs end-to-end on repos where deterministic
 *  grouping alone covers every file. */
export function createLlmAdapter(env: NodeJS.ProcessEnv = process.env): LlmAdapter {
  if (env.OPENAI_API_KEY) {
    return new OpenAiLlmAdapter({ apiKey: env.OPENAI_API_KEY, model: env.OPENAI_MODEL });
  }
  return new NotImplementedLlmAdapter();
}
