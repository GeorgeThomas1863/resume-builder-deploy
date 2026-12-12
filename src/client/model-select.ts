import { buildModelOptions, BUILDER_DEFAULT_LINES, SCREENER_DEFAULT_LINES, DEFAULT_MODEL_LINEUP, getModelLine, MODEL_LINES, type ModelLineup, type Provider } from "../shared/models.ts";

let currentLineup: ModelLineup = structuredClone(DEFAULT_MODEL_LINEUP);

export async function loadModelLineup(): Promise<void> {
  try {
    const response = await fetch("/model-lineup");
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const result = await response.json();
    if (result.success) applyModelLineup(result.data?.lineup);
  } catch (error) {
    console.warn("Model lineup unavailable; using defaults", error);
  }
}

export function applyModelLineup(lineup: unknown): void {
  if (!lineup || typeof lineup !== "object") return;
  for (const provider of ["openai", "anthropic"] as const) {
    const entries = (lineup as Record<string, unknown>)[provider];
    const valid = pickValidLines(provider, entries);
    if (Object.keys(valid).length) currentLineup[provider] = valid;
  }
  refreshModelSelects();
}

export function refreshModelSelects(): void {
  refreshExistingSelect("ai-type-select", "model-select");
  refreshExistingSelect("screener-ai-type-select", "screener-model-select");
}

export function refreshProviderModels(provider: Provider, selectId: string, preserve = false): void {
  const select = document.getElementById(selectId) as HTMLSelectElement | null;
  if (!select) return;
  const options = buildModelOptions(currentLineup)[provider];
  const wanted = chooseModelValue(provider, preserve ? select.value : "", selectId);
  select.replaceChildren();
  for (const model of options) {
    const option = document.createElement("option");
    option.value = model.value;
    option.textContent = model.text;
    option.selected = model.value === wanted;
    select.append(option);
  }
}

function pickValidLines(provider: "openai" | "anthropic", entries: unknown): Record<string, string> {
  const valid: Record<string, string> = {};
  if (!entries || typeof entries !== "object") return valid;
  for (const line of MODEL_LINES[provider]) {
    const id = (entries as Record<string, unknown>)[line];
    if (typeof id === "string" && getModelLine(provider, id) === line) valid[line] = id;
  }
  return valid;
}

function refreshExistingSelect(providerId: string, selectId: string): void {
  const provider = document.getElementById(providerId) as HTMLSelectElement | null;
  if (!provider || provider.value === "local") return;
  refreshProviderModels(provider.value as Provider, selectId, true);
}

function chooseModelValue(provider: Provider, current: string, selectId: string): string {
  const options = buildModelOptions(currentLineup)[provider];
  for (const option of options) if (option.value === current) return current;
  if (provider === "local") return options[0]?.value ?? "";
  const modelProvider = provider === "chatgpt" ? "openai" : "anthropic";
  const line = getModelLine(modelProvider, current);
  for (const option of options) {
    if (line && getModelLine(modelProvider, option.value) === line) return option.value;
  }
  const defaults = selectId === "model-select" ? BUILDER_DEFAULT_LINES : SCREENER_DEFAULT_LINES;
  const defaultLine = defaults[provider];
  for (const option of options) {
    if (getModelLine(modelProvider, option.value) === defaultLine) return option.value;
  }
  return options[0]?.value ?? "";
}
