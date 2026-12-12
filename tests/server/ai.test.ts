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
const base = { modelType: "model", messageInput: [{ role: "system" as const, content: "system" }, { role: "user" as const, content: "user" }], maxTokens: 1000, temperature: 1.5, serviceTier: "priority" as const };
beforeEach(() => {
  vi.clearAllMocks();
  mocks.responses.mockResolvedValue({ output_text: "output" });
  mocks.chat.mockResolvedValue({ choices: [{ message: { content: "output" } }] });
  mocks.messages.mockResolvedValue({ content: [{ type: "text", text: "output" }] });
});
afterEach(() => vi.restoreAllMocks());
it("uses OpenAI Responses text.format, strict mode, sampling and service tier", async () => {
  const schema = buildSchema("chatgpt");
  await expect(runSendToAI({ ...base, aiType: "chatgpt", schema })).resolves.toBe("output");
  expect(mocks.openai).toHaveBeenCalledWith({ apiKey: "openai-key", baseURL: "https://openai.test" });
  expect(mocks.responses).toHaveBeenCalledWith({ model: "model", input: base.messageInput, temperature: 1.5, max_output_tokens: 1000, service_tier: "priority", text: { format: { type: "json_schema", ...schema, strict: true } } });
});
it("uses local chat completions and the local schema envelope", async () => {
  const schema = buildSchema("local");
  await expect(runSendToAI({ ...base, aiType: "local", schema })).resolves.toBe("output");
  expect(mocks.openai).toHaveBeenCalledWith({ apiKey: "local-key", baseURL: "https://local.test" });
  expect(mocks.chat).toHaveBeenCalledWith({ model: "model", messages: base.messageInput, response_format: schema, max_tokens: 1000, temperature: 1.5 });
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
for (const model of ["claude-sonnet-4-7", "claude-haiku-5-5", "claude-haiku-4-5", "claude-haiku-4-5-20251001"]) {
  it("shapes Claude request for " + model, async () => {
    const schema = buildSchema("claude");
    await runSendToAI({ ...base, modelType: model, aiType: "claude", schema });
    expect(mocks.anthropic).toHaveBeenCalledWith({ apiKey: "claude-key", timeout: 3600000 });
    const expected = { model, max_tokens: 1000, system: [{ type: "text", text: "system", cache_control: { type: "ephemeral", ttl: "1h" } }], messages: [base.messageInput[1]], output_config: { format: { type: "json_schema", schema: "schema" in schema ? schema.schema : undefined } } };
    const supportsTemperature = model === "claude-haiku-4-5" || model === "claude-haiku-4-5-20251001";
    expect(mocks.messages).toHaveBeenCalledWith(supportsTemperature ? { ...expected, temperature: 1 } : expected);
  });
}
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
