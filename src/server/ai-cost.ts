import { MODEL_PRICES } from "../shared/models.ts";
import type { TokenUsage } from "./ai.ts";

export interface PassRecord { pass: "builder" | "screener"; model: string; elapsedMs: number; usage?: TokenUsage }

export function logPassCost(record: PassRecord): void {
  const { pass, model, elapsedMs, usage } = record;
  const tokens = usage ? describeTokens(usage) : "usage not reported";
  console.log(`[cost] ${pass} pass on ${model}: ${formatSeconds(elapsedMs)}, ${tokens}, ${describeCost(record)}`);
}

export function logRunCost(records: PassRecord[]): void {
  let total = 0;
  let elapsedMs = 0;
  const unpriced: string[] = [];
  for (const record of records) {
    elapsedMs += record.elapsedMs;
    const cost = estimateCost(record);
    if (cost === undefined) unpriced.push(record.pass);
    else total += cost;
  }
  const missing = unpriced.length ? ` (no cost for: ${unpriced.join(", ")})` : "";
  console.log(`[cost] run total: ${records.length} AI pass(es), ${formatSeconds(elapsedMs)}, ${formatDollars(total)}${missing}`);
}

export function formatSeconds(ms: number): string {
  return `${Math.round(ms / 1000)}s`;
}

function describeTokens(usage: TokenUsage): string {
  const { inputTokens, cachedInputTokens, cacheWriteTokens, outputTokens } = usage;
  return `tokens in=${inputTokens} cached=${cachedInputTokens} cache-write=${cacheWriteTokens} out=${outputTokens}`;
}

function describeCost(record: PassRecord): string {
  if (!MODEL_PRICES[record.model]) return `no price listed for ${record.model}`;
  const cost = estimateCost(record);
  return cost === undefined ? "cost unknown" : formatDollars(cost);
}

function estimateCost({ model, usage }: PassRecord): number | undefined {
  const price = MODEL_PRICES[model];
  if (!price || !usage) return undefined;
  const dollars = usage.inputTokens * price.input + usage.cachedInputTokens * price.cachedInput
    + usage.cacheWriteTokens * price.cacheWrite + usage.outputTokens * price.output;
  return dollars / 1_000_000;
}

function formatDollars(dollars: number): string {
  return `$${dollars.toFixed(4)}`;
}
