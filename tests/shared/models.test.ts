import { describe, expect, it } from "vitest";
import {
  buildModelOptions, buildModelLabel, isOfferedModel, DEFAULT_MODEL_LINEUP,
  BUILDER_DEFAULT_LINES, SCREENER_DEFAULT_LINES, CHATGPT_EXTRA_MODELS, LOCAL_MODELS,
} from "../../src/shared/models.ts";

describe("model options", () => {
  it("orders the stored lineup by RB lines and appends extras", () => {
    const options = buildModelOptions(DEFAULT_MODEL_LINEUP);
    expect(options.chatgpt).toEqual([
      { value: "gpt-6.2-astra", text: "GPT 6.2 Astra" },
      { value: "gpt-6.2-sol", text: "GPT 6.2 Sol" },
      { value: "gpt-6.1-terra", text: "GPT 6.1 Terra" },
      { value: "gpt-6-luna", text: "GPT 6 Luna" },
      ...CHATGPT_EXTRA_MODELS,
    ]);
    expect(options.claude).toEqual([
      { value: "claude-fable-5-2", text: "Claude Fable 5.2" },
      { value: "claude-opus-5-5", text: "Claude Opus 5.5" },
      { value: "claude-sonnet-5-5", text: "Claude Sonnet 5.5" },
      { value: "claude-haiku-5-5", text: "Claude Haiku 5.5" },
    ]);
    expect(options.local).toEqual(LOCAL_MODELS);
  });

  it("uses supplied versions, ignores mismatched lines and keeps input unchanged", () => {
    const lineup = { openai: { sol: "gpt-7-sol", terra: "gpt-7-luna" }, anthropic: { opus: "claude-opus-6-1-20261201" } };
    const before = structuredClone(lineup);
    expect(buildModelOptions(lineup).chatgpt).toEqual([
      { value: "gpt-7-sol", text: "GPT 7 Sol" }, ...CHATGPT_EXTRA_MODELS,
    ]);
    expect(buildModelOptions(lineup).claude).toEqual([{ value: "claude-opus-6-1-20261201", text: "Claude Opus 6.1" }]);
    expect(lineup).toEqual(before);
  });

  it("matches RB major-only, minor and dated labels", () => {
    expect(buildModelLabel("anthropic", "claude-fable-5")).toBe("Claude Fable 5");
    expect(buildModelLabel("anthropic", "claude-haiku-4-5-20251001")).toBe("Claude Haiku 4.5");
    expect(buildModelLabel("openai", "gpt-7.12-terra")).toBe("GPT 7.12 Terra");
    expect(buildModelLabel("openai", "unknown")).toBe("unknown");
  });

  it("retains fallback lists when a provider supplies no valid lines", () => {
    expect(buildModelOptions({ openai: {}, anthropic: {} })).toEqual(buildModelOptions());
    expect(buildModelOptions({ openai: { sol: "not-a-model" }, anthropic: {} })).toEqual(buildModelOptions());
  });

  it("offers lineup, extra and local ids only for their provider", () => {
    const options = buildModelOptions();
    for (const provider of ["chatgpt", "claude", "local"] as const) {
      for (const option of options[provider]) expect(isOfferedModel(provider, option.value)).toBe(true);
    }
    expect(isOfferedModel("claude", "gpt-5.5")).toBe(false);
    expect(isOfferedModel("chatgpt", "gpt-5.6-sol")).toBe(false);
    expect(isOfferedModel("other", "gpt-5.5")).toBe(false);
    expect(isOfferedModel("local", "unknown")).toBe(false);
    const lineup = { openai: { sol: "gpt-7-sol" }, anthropic: {} };
    expect(isOfferedModel("chatgpt", "gpt-7-sol", lineup)).toBe(true);
    expect(isOfferedModel("chatgpt", "gpt-6.2-sol", lineup)).toBe(false);
  });

  it("keeps returned lists independent of shared defaults", () => {
    const options = buildModelOptions();
    options.local[0]!.text = "changed";
    options.chatgpt.length = 0;
    expect(buildModelOptions().local).toEqual(LOCAL_MODELS);
    expect(buildModelOptions().chatgpt).toHaveLength(7);
  });

  it("selects the specified builder and screener default lines", () => {
    expect(BUILDER_DEFAULT_LINES).toEqual({ chatgpt: "terra", claude: "opus" });
    expect(SCREENER_DEFAULT_LINES).toEqual({ chatgpt: "sol", claude: "opus" });
  });
});
