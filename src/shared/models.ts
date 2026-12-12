export type Provider = "chatgpt" | "claude" | "local";
export type ModelProvider = "openai" | "anthropic";
export interface ModelOption { value: string; text: string }
export interface ModelLineup {
  openai: Partial<Record<"astra" | "sol" | "terra" | "luna", string>>;
  anthropic: Partial<Record<"fable" | "opus" | "sonnet" | "haiku", string>>;
}
export type ServiceTier = "priority" | "default" | "flex";

export const PROVIDERS = [
  { value: "chatgpt", text: "ChatGPT" },
  { value: "claude", text: "Claude" },
  { value: "local", text: "Local LLM" },
] as const;
export const MODEL_LINES = {
  openai: ["astra", "sol", "terra", "luna"],
  anthropic: ["fable", "opus", "sonnet", "haiku"],
} as const;
export const DEFAULT_MODEL_LINEUP: ModelLineup = {
  openai: { sol: "gpt-6.2-sol", terra: "gpt-6.1-terra", luna: "gpt-6-luna", astra: "gpt-6.2-astra" },
  anthropic: { fable: "claude-fable-5-2", opus: "claude-opus-5-5", sonnet: "claude-sonnet-5-5", haiku: "claude-haiku-5-5" },
};
export const CHATGPT_EXTRA_MODELS: readonly ModelOption[] = [
  { value: "gpt-5.5", text: "GPT 5.5" },
  { value: "gpt-5.4-mini", text: "GPT 5.4 Mini" },
  { value: "gpt-5.4-nano", text: "GPT 5.4 Nano (cheapest)" },
];
export const LOCAL_MODELS: readonly ModelOption[] = [
  { value: "meta-llama-3.1-8b-instruct", text: "Meta-Llama 3.1 8B Instruct" },
];
export const BUILDER_DEFAULT_LINES = { chatgpt: "terra", claude: "opus" } as const;
export const SCREENER_DEFAULT_LINES = { chatgpt: "sol", claude: "opus" } as const;
export const SERVICE_TIERS = [
  { value: "priority", text: "Priority (Decent Speed)", selected: true },
  { value: "default", text: "Default (SLOW)" },
  { value: "flex", text: "Flex (cheapest / VERY SLOW)" },
] as const;
export const MAX_TOKENS_RANGE = { min: 1000, max: 1000000, default: 50000, step: 1000 } as const;
export const TEMPERATURE_RANGE = { min: 0, max: 2, default: 1, step: 0.1 } as const;
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
export const STORED_RESUME_TTL_MS = 24 * 60 * 60 * 1000;
export const SCREENER_MIN_TOKENS = 16000;

const MODEL_PATTERNS = {
  openai: /^gpt-(\d+(?:\.\d+)?)-(astra|sol|terra|luna)$/,
  anthropic: /^claude-(fable|opus|sonnet|haiku)-(\d+)(?:-(\d{1,2}))?(?:-\d{8})?$/,
};

export function buildModelOptions(lineup: ModelLineup = DEFAULT_MODEL_LINEUP): Record<Provider, ModelOption[]> {
  return {
    chatgpt: [...buildProviderOptions("openai", lineup.openai), ...copyOptions(CHATGPT_EXTRA_MODELS)],
    claude: buildProviderOptions("anthropic", lineup.anthropic),
    local: copyOptions(LOCAL_MODELS),
  };
}

export function isOfferedModel(provider: string, modelId: string, lineup: ModelLineup = DEFAULT_MODEL_LINEUP): boolean {
  if (provider !== "chatgpt" && provider !== "claude" && provider !== "local") return false;
  for (const option of buildModelOptions(lineup)[provider]) {
    if (option.value === modelId) return true;
  }
  return false;
}

function buildProviderOptions(provider: ModelProvider, entries: Record<string, string | undefined>): ModelOption[] {
  const options: ModelOption[] = [];
  for (const line of MODEL_LINES[provider]) {
    const value = entries[line];
    if (!value || getModelLine(provider, value) !== line) continue;
    options.push({ value, text: buildModelLabel(provider, value) });
  }
  // RB retains the fallback list when a provider has no usable lineup entries.
  if (options.length === 0 && entries !== DEFAULT_MODEL_LINEUP[provider]) {
    return buildProviderOptions(provider, DEFAULT_MODEL_LINEUP[provider]);
  }
  return options;
}

function copyOptions(options: readonly ModelOption[]): ModelOption[] {
  const copies: ModelOption[] = [];
  for (const option of options) copies.push({ ...option });
  return copies;
}

export function getModelLine(provider: ModelProvider, id: string): string | undefined {
  const match = MODEL_PATTERNS[provider].exec(id);
  return provider === "openai" ? match?.[2] : match?.[1];
}

export function buildModelLabel(provider: ModelProvider, id: string): string {
  const match = MODEL_PATTERNS[provider].exec(id);
  if (!match) return id;
  if (provider === "openai") return `GPT ${match[1]} ${capitalize(match[2]!)}`;
  const version = match[3] === undefined ? match[2] : `${match[2]}.${match[3]}`;
  return `Claude ${capitalize(match[1]!)} ${version}`;
}

function capitalize(word: string): string {
  return word.charAt(0).toUpperCase() + word.slice(1);
}

export const MODEL_OPTIONS = buildModelOptions();
