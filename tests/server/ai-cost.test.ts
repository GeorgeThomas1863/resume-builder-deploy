import { afterEach, describe, expect, it, vi } from "vitest";
import { logPassCost } from "../../src/server/ai-cost.ts";

const usage = { inputTokens: 1_000_000, cachedInputTokens: 0, cacheWriteTokens: 0, outputTokens: 1_000_000 };

afterEach(() => {
  vi.restoreAllMocks();
});

describe("AI pass cost log", () => {
  it.each([
    ["a priced model with usage", "gpt-6.1-terra", usage, "$6.0000"],
    ["a priced model without usage", "gpt-6.1-terra", undefined, "cost unknown"],
    ["a model with no price, with usage", "meta-llama-3.1-8b-instruct", usage, "no price listed for meta-llama-3.1-8b-instruct"],
    ["a model with no price, without usage", "meta-llama-3.1-8b-instruct", undefined, "no price listed for meta-llama-3.1-8b-instruct"],
  ])("logs the cost of %s", (_case, model, passUsage, expected) => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    logPassCost({ pass: "builder", model, elapsedMs: 1000, usage: passUsage });
    expect(log.mock.calls[0]![0]).toContain(`, ${expected}`);
  });
});
