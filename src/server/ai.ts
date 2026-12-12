import { OpenAI } from "openai";
import Anthropic from "@anthropic-ai/sdk";
import { loadConfig } from "./config.ts";
import type { Config } from "./config.ts";
import type { Provider, ServiceTier } from "../shared/models.ts";
import type { Message, NamedSchema, SchemaFormat } from "./messages.ts";

export interface AiRequest {
  aiType: Provider;
  modelType: string;
  messageInput: Message[];
  schema: SchemaFormat;
  maxTokens: number;
  temperature: number;
  serviceTier: ServiceTier;
}
const CLAUDE_TEMPERATURE_MODELS = new Set(["claude-haiku-4-5", "claude-haiku-4-5-20251001"]);
let config: Readonly<Config> | undefined;

export async function runSendToAI(request: AiRequest): Promise<string> {
  try {
    return requireOutput(await sendProviderRequest(request));
  } catch (cause) {
    const reason = cause instanceof Error ? cause.message : String(cause);
    throw new Error(`${request.aiType} request failed for ${request.modelType}: ${reason}`, { cause });
  }
}

async function sendProviderRequest(request: AiRequest): Promise<string | null | undefined> {
  if (request.aiType === "chatgpt") return runChatGPT(request);
  if (request.aiType === "claude") return runClaude(request);
  return runLocalAI(request);
}

function requireOutput(text: string | null | undefined): string {
  if (typeof text !== "string" || !text.trim()) throw new Error("Empty output");
  return text;
}

async function runChatGPT(request: AiRequest): Promise<string> {
  const { modelType, messageInput, temperature, maxTokens, serviceTier } = request;
  const { name, schema } = unwrapSchema(request.schema);
  const client = buildOpenAIClient();
  const data = await client.responses.create({
    model: modelType, input: messageInput, temperature, max_output_tokens: maxTokens, service_tier: serviceTier,
    text: { format: { type: "json_schema", name, schema, strict: true } },
  });
  return data.output_text;
}

async function runClaude(request: AiRequest): Promise<string | undefined> {
  const client = buildAnthropicClient();
  const response = await client.messages.create(buildClaudeRequest(request));
  for (const block of response.content) {
    if (block.type === "text") return block.text;
  }
  return undefined;
}

async function runLocalAI(request: AiRequest): Promise<string | null | undefined> {
  const { modelType, messageInput, maxTokens, temperature, schema } = request;
  if (!("json_schema" in schema)) throw new Error("Local request requires a json_schema envelope");
  const client = buildLocalClient();
  const data = await client.chat.completions.create({
    model: modelType, messages: messageInput, response_format: schema, max_tokens: maxTokens, temperature,
  });
  return data.choices[0]?.message.content;
}

function unwrapSchema(schema: SchemaFormat): NamedSchema {
  return "json_schema" in schema ? schema.json_schema : schema;
}

function buildOpenAIClient(): OpenAI {
  const { openaiApiKey, openaiApiBaseUrl } = getConfig();
  return new OpenAI({ apiKey: openaiApiKey, baseURL: openaiApiBaseUrl });
}

function buildAnthropicClient(): Anthropic {
  return new Anthropic({ apiKey: getConfig().anthropicApiKey, timeout: 3_600_000 });
}

function buildClaudeRequest(request: AiRequest): Anthropic.MessageCreateParamsNonStreaming {
  const { modelType, maxTokens, temperature, messageInput } = request;
  const { system, messages } = splitClaudeMessages(messageInput);
  return {
    model: modelType, max_tokens: maxTokens,
    system: [{ type: "text", text: system, cache_control: { type: "ephemeral", ttl: "1h" } }],
    messages, output_config: { format: { type: "json_schema", schema: unwrapSchema(request.schema).schema } },
    ...(CLAUDE_TEMPERATURE_MODELS.has(modelType) ? { temperature: Math.min(temperature, 1) } : {}),
  };
}

// The OpenAI SDK fills a missing apiKey or baseURL from OPENAI_* variables, which would send local requests to OpenAI.
function buildLocalClient(): OpenAI {
  const { localApiKey, localApiBaseUrl } = getConfig();
  if (!localApiBaseUrl) throw new Error("LOCAL_API_BASE_URL is not configured");
  if (!localApiKey) throw new Error("LOCAL_API_KEY is not configured (use any placeholder if the local server needs no key)");
  return new OpenAI({ apiKey: localApiKey, baseURL: localApiBaseUrl });
}

function getConfig(): Readonly<Config> {
  config ??= loadConfig();
  return config;
}

function splitClaudeMessages(input: Message[]): { system: string; messages: Anthropic.MessageParam[] } {
  let system: string | undefined;
  const messages: Anthropic.MessageParam[] = [];
  for (const message of input) {
    if (message.role === "system") system ??= message.content;
    else messages.push({ role: message.role, content: message.content });
  }
  return { system: system ?? "", messages };
}
