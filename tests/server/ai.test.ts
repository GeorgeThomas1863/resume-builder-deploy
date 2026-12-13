import { afterEach, beforeEach, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ responses: vi.fn(), chat: vi.fn(), messages: vi.fn(), openai: vi.fn(), anthropic: vi.fn(),
  config: { openaiApiKey: "openai-key", openaiApiBaseUrl: "https://openai.test", localApiKey: "local-key" as string | undefined, localApiBaseUrl: "https://local.test" as string | undefined, anthropicApiKey: "claude-key" } }));
vi.mock("openai", () => ({ OpenAI: class {
  constructor(options: unknown) { mocks.openai(options); }
  responses = { create: mocks.responses };
  chat = { completions: { create: mocks.chat } };
} }));
vi.mock("@anthropic-ai/sdk", () => ({ default: class {
  constructor(options: unknown) { mocks.anthropic(options); }
  messages = { create: mocks.messages };
} }));
vi.mock("../../src/server/config.ts", () => ({ loadConfig: () => mocks.config }));
import { runSendToAI } from "../../src/server/ai.ts";
import { buildSchema } from "../../src/server/messages.ts";
const base = { modelType: "model", messageInput: [{ role: "system" as const, content: "system" }, { role: "user" as const, content: "user" }] };
beforeEach(() => {
  vi.clearAllMocks();
  mocks.responses.mockResolvedValue({ output_text: "output" });
  mocks.chat.mockResolvedValue({ choices: [{ message: { content: "output" } }] });
  mocks.messages.mockResolvedValue({ content: [{ type: "text", text: "output" }] });
});
afterEach(() => vi.restoreAllMocks());
it("uses OpenAI Responses text.format, strict mode and the output cap, without temperature or service tier", async () => {
  const schema = buildSchema("chatgpt");
  await expect(runSendToAI({ ...base, aiType: "chatgpt", schema })).resolves.toEqual({ text: "output", usage: undefined });
  expect(mocks.openai).toHaveBeenCalledWith({ apiKey: "openai-key", baseURL: "https://openai.test" });
  expect(mocks.responses).toHaveBeenCalledWith({ model: "model", input: base.messageInput, max_output_tokens: 100000, text: { format: { type: "json_schema", ...schema, strict: true } } });
});
it("uses local chat completions, the local schema envelope and the output cap, without temperature", async () => {
  const schema = buildSchema("local");
  await expect(runSendToAI({ ...base, aiType: "local", schema })).resolves.toEqual({ text: "output", usage: undefined });
  expect(mocks.openai).toHaveBeenCalledWith({ apiKey: "local-key", baseURL: "https://local.test" });
  expect(mocks.chat).toHaveBeenCalledWith({ model: "model", messages: base.messageInput, response_format: schema, max_tokens: 100000 });
});
for (const missing of ["localApiBaseUrl", "localApiKey"] as const) {
  it(`refuses local requests without ${missing} instead of falling back to OpenAI defaults`, async () => {
    const saved = mocks.config[missing];
    mocks.config[missing] = undefined;
    try {
      await expect(runSendToAI({ ...base, aiType: "local", schema: buildSchema("local") })).rejects.toThrow("is not configured");
      expect(mocks.openai).not.toHaveBeenCalled();
    } finally {
      mocks.config[missing] = saved;
    }
  });
}
it("shapes the Claude request with the output cap and without temperature", async () => {
  const schema = buildSchema("claude");
  await runSendToAI({ ...base, modelType: "claude-opus-5-5", aiType: "claude", schema });
  expect(mocks.anthropic).toHaveBeenCalledWith({ apiKey: "claude-key", timeout: 3600000 });
  expect(mocks.messages).toHaveBeenCalledWith({ model: "claude-opus-5-5", max_tokens: 100000, system: [{ type: "text", text: "system", cache_control: { type: "ephemeral", ttl: "1h" } }], messages: [base.messageInput[1]], output_config: { format: { type: "json_schema", schema: "schema" in schema ? schema.schema : undefined } } });
});
for (const provider of ["chatgpt", "claude", "local"] as const) {
  it("throws contextual errors with cause for " + provider, async () => {
    const cause = new Error("unavailable");
    mocks.responses.mockRejectedValueOnce(cause);
    mocks.chat.mockRejectedValueOnce(cause);
    mocks.messages.mockRejectedValueOnce(cause);
    await expect(runSendToAI({ ...base, aiType: provider, schema: buildSchema(provider) })).rejects.toMatchObject({ message: `${provider} request failed for model: unavailable`, cause });
  });
  it("rejects empty output for " + provider, async () => {
    mocks.responses.mockResolvedValueOnce({ output_text: " " });
    mocks.chat.mockResolvedValueOnce({ choices: [] });
    mocks.messages.mockResolvedValueOnce({ content: [] });
    await expect(runSendToAI({ ...base, aiType: provider, schema: buildSchema(provider) })).rejects.toThrow(`${provider} request failed for model: Empty output`);
  });
}

it("counts cached and cache-write tokens apart from full-price input for each provider", async () => {
  for (const mock of [mocks.responses, mocks.messages, mocks.chat]) mock.mockReset();
  mocks.responses.mockResolvedValueOnce({ output_text: "output", usage: { input_tokens: 100, input_tokens_details: { cached_tokens: 40 }, output_tokens: 7 } });
  mocks.messages.mockResolvedValueOnce({ content: [{ type: "text", text: "output" }], usage: { input_tokens: 60, cache_read_input_tokens: 30, cache_creation_input_tokens: 10, output_tokens: 7 } });
  mocks.chat.mockResolvedValueOnce({ choices: [{ message: { content: "output" } }], usage: { prompt_tokens: 50, completion_tokens: 7 } });
  expect((await runSendToAI({ ...base, aiType: "chatgpt", schema: buildSchema("chatgpt") })).usage).toEqual({ inputTokens: 60, cachedInputTokens: 40, cacheWriteTokens: 0, outputTokens: 7 });
  expect((await runSendToAI({ ...base, aiType: "claude", schema: buildSchema("claude") })).usage).toEqual({ inputTokens: 60, cachedInputTokens: 30, cacheWriteTokens: 10, outputTokens: 7 });
  expect((await runSendToAI({ ...base, aiType: "local", schema: buildSchema("local") })).usage).toEqual({ inputTokens: 50, cachedInputTokens: 0, cacheWriteTokens: 0, outputTokens: 7 });
});
