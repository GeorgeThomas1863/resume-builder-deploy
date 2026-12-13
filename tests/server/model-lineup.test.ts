import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";

import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const files = vi.hoisted(() => new Map<string, string>());
const mocks = vi.hoisted(() => ({
  anthropicList: vi.fn(),
  openaiList: vi.fn(),
  checkAnthropicModelCompat: vi.fn(),
  fetchOpenAIModelCompat: vi.fn(),
}));

vi.mock("node:fs", () => ({
  existsSync: (path: string) => files.has(path),
  mkdirSync: vi.fn(),
  readFileSync: (path: string) => {
    if (!files.has(path)) throw Object.assign(new Error("Missing lineup"), { code: "ENOENT" });
    return files.get(path);
  },
  writeFileSync: (path: string, text: string) => { files.set(path, text); },
  renameSync: vi.fn((from: string, to: string) => {
    if (!files.has(from)) throw new Error("Temporary lineup missing");
    files.set(to, files.get(from)!); files.delete(from);
  }),
}));
vi.mock("@anthropic-ai/sdk", () => ({
  default: class {
    models = { list: (args: unknown) => mocks.anthropicList(args) };
  },
}));
vi.mock("openai", () => ({
  default: class {
    models = { list: () => mocks.openaiList() };
  },
}));
vi.mock("../../src/server/model-compat.ts", () => ({
  checkAnthropicModelCompat: mocks.checkAnthropicModelCompat,
  fetchOpenAIModelCompat: mocks.fetchOpenAIModelCompat,
}));

import {
  DEFAULT_MODEL_LINEUP,
  getModelLine,
  getModelLineup,
  loadModelLineup,
  pickLatestAnthropicModels,
  pickLatestOpenAIModels,
  updateModelLineup,
} from "../../src/server/model-lineup.ts";

const asyncList = (items: object[]) => (async function* () { for (const item of items) yield item; })();
const claude = (id: string, createdAt = "2026-01-01T00:00:00Z", extra = {}) => ({ id, created_at: createdAt, ...extra });

let lineupPath: string;
const ignore = () => {};
const config = { modelLineupPath: "", openaiApiKey: "test", openaiApiBaseUrl: undefined, anthropicApiKey: "test" };

beforeEach(() => {
  vi.clearAllMocks();
  files.clear();
  lineupPath = join(".Codex", ".tmp", "lineup-" + crypto.randomUUID(), "sub", "model-lineup.json");
  config.modelLineupPath = lineupPath;
  loadModelLineup(config);
  mocks.anthropicList.mockReturnValue(asyncList([]));
  mocks.openaiList.mockReturnValue(asyncList([]));
  mocks.checkAnthropicModelCompat.mockReturnValue({ compatible: true, reason: null });
  mocks.fetchOpenAIModelCompat.mockResolvedValue({ compatible: true, reason: null });
});

describe("model ids", () => {
  it("maps ids to lines and rejects unknown ids", () => {
    expect(getModelLine("openai", "gpt-5.6-terra")).toBe("terra");
    expect(getModelLine("openai", "gpt-5.4-mini")).toBeNull();
    expect(getModelLine("anthropic", "claude-opus-4-8")).toBe("opus");
    expect(getModelLine("anthropic", "claude-haiku-4-5-20251001")).toBe("haiku");
    expect(getModelLine("anthropic", "claude-3-opus")).toBeNull();
  });
});

describe("defaults and loading", () => {
  it("loads the stored lineup using the startup config after import", async () => {
    mkdirAndWrite(lineupPath, { lineup: { anthropic: { opus: "claude-opus-9-9" } } });

    vi.resetModules();
    const freshLineup = await import("../../src/server/model-lineup.ts");
    config.modelLineupPath = lineupPath;

    expect(freshLineup.loadModelLineup(config).anthropic.opus).toBe("claude-opus-9-9");
  });

  it("uses the defaults when no file exists", () => {
    expect(getModelLineup()).toEqual(DEFAULT_MODEL_LINEUP);
  });

  it("keeps the newer of stored and default per line and ignores misplaced ids", () => {
    mkdirAndWrite(lineupPath, { lineup: { openai: { sol: "gpt-10.1-sol", terra: "gpt-5.1-terra", luna: "gpt-5.6-sol" }, anthropic: { opus: "claude-opus-9-5" } } });
    loadModelLineup(config);
    const lineup = getModelLineup();
    expect(lineup.openai.sol).toBe("gpt-10.1-sol");
    expect(lineup.openai.terra).toBe(DEFAULT_MODEL_LINEUP.openai.terra);
    expect(lineup.openai.luna).toBe(DEFAULT_MODEL_LINEUP.openai.luna);
    expect(lineup.anthropic.opus).toBe("claude-opus-9-5");
    expect(lineup.anthropic.sonnet).toBe(DEFAULT_MODEL_LINEUP.anthropic.sonnet);
  });

  it("falls back to defaults on a corrupt file", () => {
    mkdirAndWrite(lineupPath, null, "{not json");
    loadModelLineup(config);
    expect(getModelLineup()).toEqual(DEFAULT_MODEL_LINEUP);
  });
});

function mkdirAndWrite(path: string, obj: unknown, raw?: string) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, raw ?? JSON.stringify(obj));
}

describe("pickLatestAnthropicModels", () => {
  it("prefers a higher version over a later-released current-version snapshot", async () => {
    mocks.anthropicList.mockReturnValue(asyncList([claude("claude-opus-4-8-20261001", "2026-10-01T00:00:00Z"), claude("claude-opus-9-1", "2026-06-01T00:00:00Z")]));

    const { ids } = await pickLatestAnthropicModels();

    expect(ids.opus).toBe("claude-opus-9-1");
  });

  it("picks the newest compatible candidate per line and keeps the current id when nothing is newer", async () => {
    mocks.anthropicList.mockReturnValue(
      asyncList([claude("claude-opus-9-1", "2026-06-01T00:00:00Z"), claude("claude-opus-4-8", "2026-01-01T00:00:00Z"), claude("claude-haiku-4-5", "2025-10-01T00:00:00Z"), claude("not-a-model")]),
    );
    const { ids, skipped } = await pickLatestAnthropicModels();
    expect(ids).toEqual({ opus: "claude-opus-9-1", haiku: DEFAULT_MODEL_LINEUP.anthropic.haiku });
    expect(skipped).toEqual([]);
  });

  it("skips incompatible newer models and falls through to the next candidate", async () => {
    mocks.anthropicList.mockReturnValue(asyncList([claude("claude-opus-9-2", "2026-07-01T00:00:00Z"), claude("claude-opus-9-1", "2026-06-01T00:00:00Z")]));
    mocks.checkAnthropicModelCompat.mockImplementation((model: { id: string }) => (model.id === "claude-opus-9-2" ? { compatible: false, reason: "structured outputs not supported" } : { compatible: true, reason: null }));
    const { ids, skipped } = await pickLatestAnthropicModels();
    expect(ids.opus).toBe("claude-opus-9-1");
    expect(skipped).toEqual([{ provider: "anthropic", line: "opus", id: "claude-opus-9-2", reason: "structured outputs not supported" }]);
  });

  it("drops deprecated and retired models", async () => {
    mocks.anthropicList.mockReturnValue(asyncList([claude("claude-opus-9-9", "2026-09-01T00:00:00Z", { lifecycle: "deprecated" }), claude("claude-opus-9-1", "2026-06-01T00:00:00Z")]));
    const { ids } = await pickLatestAnthropicModels();
    expect(ids.opus).toBe("claude-opus-9-1");
  });

  it("prefers the plain alias over a dated snapshot with the same created_at", async () => {
    mocks.anthropicList.mockReturnValue(asyncList([claude("claude-sonnet-9-1-20260601", "2026-06-01T00:00:00Z"), claude("claude-sonnet-9-1", "2026-06-01T00:00:00Z")]));
    const { ids } = await pickLatestAnthropicModels();
    expect(ids.sonnet).toBe("claude-sonnet-9-1");
  });
});

describe("pickLatestOpenAIModels", () => {
  it("picks the highest compatible version per line and ignores ids outside the lines", async () => {
    mocks.openaiList.mockReturnValue(asyncList([{ id: "gpt-10-sol" }, { id: "gpt-10.1-sol" }, { id: "gpt-5.6-terra" }, { id: "gpt-5.4-mini" }, { id: "whisper-1" }]));
    const { ids } = await pickLatestOpenAIModels();
    expect(ids.sol).toBe("gpt-10.1-sol");
    expect(ids.terra).toBe(DEFAULT_MODEL_LINEUP.openai.terra);
    expect(Object.keys(ids)).toEqual(["sol", "terra"]);
    expect(mocks.fetchOpenAIModelCompat).toHaveBeenCalledTimes(1);
  });

  it("skips incompatible and shut down models and records the reason", async () => {
    const past = Math.floor(Date.now() / 1000) - 1000;
    mocks.openaiList.mockReturnValue(asyncList([{ id: "gpt-11-sol", shutdown_date: past }, { id: "gpt-10.2-sol" }, { id: "gpt-10.1-sol" }]));
    mocks.fetchOpenAIModelCompat.mockImplementation(async (id: string) => (id === "gpt-10.2-sol" ? { compatible: false, reason: "Responses API not listed as supported" } : { compatible: true, reason: null }));
    const { ids, skipped } = await pickLatestOpenAIModels();
    expect(ids.sol).toBe("gpt-10.1-sol");
    expect(skipped).toEqual([{ provider: "openai", line: "sol", id: "gpt-10.2-sol", reason: "Responses API not listed as supported" }]);
  });

  it("treats a compat fetch error as incompatible", async () => {
    mocks.openaiList.mockReturnValue(asyncList([{ id: "gpt-10-luna" }]));
    mocks.fetchOpenAIModelCompat.mockRejectedValue(new Error("network down"));
    const { ids, skipped } = await pickLatestOpenAIModels();
    expect(ids.luna).toBeUndefined();
    expect(skipped[0]!.reason).toContain("network down");
  });
});

describe("updateModelLineup", () => {
  it("stores the new lineup, reports changes, and updates the in-memory lineup", async () => {
    mocks.anthropicList.mockReturnValue(asyncList([claude("claude-opus-9-1", "2026-06-01T00:00:00Z")]));
    mocks.openaiList.mockReturnValue(asyncList([{ id: "gpt-10-astra" }]));

    const result = await updateModelLineup(ignore);

    expect(result.success).toBe(true);
    expect(result.data!.changes).toEqual([
      { provider: "openai", line: "astra", from: DEFAULT_MODEL_LINEUP.openai.astra, to: "gpt-10-astra" },
      { provider: "anthropic", line: "opus", from: DEFAULT_MODEL_LINEUP.anthropic.opus, to: "claude-opus-9-1" },
    ]);
    expect(getModelLineup().openai.astra).toBe("gpt-10-astra");
    const stored = JSON.parse(readFileSync(lineupPath, "utf8"));
    expect(stored.lineup.anthropic.opus).toBe("claude-opus-9-1");
    expect(typeof stored.updatedAt).toBe("string");
    expect(existsSync(`${lineupPath}.tmp`)).toBe(false);
  });

  it("reports each step of the update as it happens", async () => {
    mocks.anthropicList.mockReturnValue(asyncList([claude("claude-opus-9-1", "2026-06-01T00:00:00Z")]));
    mocks.openaiList.mockReturnValue(asyncList([{ id: "gpt-10-astra" }]));
    const messages: string[] = [];
    await updateModelLineup(message => messages.push(message));
    expect(messages[0]).toBe("Checking OpenAI's model list…");
    expect(messages).toContain("OpenAI astra: testing gpt-10-astra…");
    expect(messages).toContain("Checking Anthropic's model list…");
    expect(messages).toContain("Anthropic opus: claude-opus-9-1 works with this app, switching to it");
    expect(messages.at(-1)).toBe("Saving the new model lineup…");
  });

  it("reports everything already newest when nothing changed", async () => {
    const result = await updateModelLineup(ignore);
    expect(result.success).toBe(true);
    expect(result.message).toBe("All models already newest");
    expect(result.data!.changes).toEqual([]);
  });

  it("keeps one provider's models when the other fails", async () => {
    mocks.openaiList.mockImplementation(() => {
      throw new Error("401 bad key");
    });
    mocks.anthropicList.mockReturnValue(asyncList([claude("claude-opus-9-1", "2026-06-01T00:00:00Z")]));

    const result = await updateModelLineup(ignore);

    expect(result.success).toBe(true);
    expect(result.data!.errors).toEqual([{ provider: "openai", message: "401 bad key" }]);
    expect(getModelLineup().openai).toEqual(DEFAULT_MODEL_LINEUP.openai);
    expect(getModelLineup().anthropic.opus).toBe("claude-opus-9-1");
  });

  it("fails and writes nothing when both providers fail", async () => {
    mocks.openaiList.mockImplementation(() => {
      throw new Error("a");
    });
    mocks.anthropicList.mockImplementation(() => {
      throw new Error("b");
    });

    const result = await updateModelLineup(ignore);

    expect(result.success).toBe(false);
    expect(result.data!.errors).toHaveLength(2);
    expect(existsSync(lineupPath)).toBe(false);
  });

  it("rejects a second run while one is in progress with code 409", async () => {
    let release!: () => void;
    mocks.openaiList.mockReturnValue(
      (async function* () {
        await new Promise<void>((resolve) => (release = resolve));
      })(),
    );
    const first = updateModelLineup(ignore);
    await new Promise((resolve) => setTimeout(resolve, 0));

    const second = await updateModelLineup(ignore);
    expect(second).toMatchObject({ success: false, code: 409 });

    release();
    expect((await first).success).toBe(true);
    expect((await updateModelLineup(ignore)).code).toBeUndefined();
  });
});

afterEach(() => {
  files.clear();
  vi.unstubAllGlobals();
});
it("throws with context on persistence failure and releases the update lock", async () => {
  const { renameSync } = await import("node:fs");
  vi.mocked(renameSync).mockImplementationOnce(() => { throw new Error("Permission denied"); });
  await expect(updateModelLineup(ignore)).rejects.toThrow("Model lineup update failed: Permission denied");
  expect(getModelLineup()).toEqual(DEFAULT_MODEL_LINEUP);
  expect((await updateModelLineup(ignore)).success).toBe(true);
});
describe("provider compatibility", () => {
  it("requires an explicit Anthropic structured-output capability", async () => {
    const { checkAnthropicModelCompat } = await vi.importActual<typeof import("../../src/server/model-compat.ts")>("../../src/server/model-compat.ts");
    expect(checkAnthropicModelCompat({ id: "test" }).compatible).toBe(false);
    expect(checkAnthropicModelCompat({ id: "test", capabilities: { structured_outputs: { supported: false } } }).compatible).toBe(false);
    expect(checkAnthropicModelCompat({ id: "test", capabilities: { structured_outputs: { supported: true } } })).toEqual({ compatible: true, reason: null });
  });
  it("requires Responses and structured outputs in OpenAI documentation", async () => {
    const { fetchOpenAIModelCompat } = await vi.importActual<typeof import("../../src/server/model-compat.ts")>("../../src/server/model-compat.ts");
    const fetchPage = vi.fn().mockResolvedValue(new Response("| Responses | `v1/responses` | Supported |\n## Supported features\n- structured_outputs\n"));
    vi.stubGlobal("fetch",fetchPage);
    expect((await fetchOpenAIModelCompat("gpt-10-sol")).compatible).toBe(true);
    fetchPage.mockResolvedValue(new Response("| Responses | `v1/responses` | Not supported |\n## Supported features\n- structured_outputs\n"));
    expect((await fetchOpenAIModelCompat("gpt-10-sol")).reason).toContain("Responses API");
  });
  it("falls back to the second docs URL and fails closed on network errors", async () => {
    const { fetchOpenAIModelCompat } = await vi.importActual<typeof import("../../src/server/model-compat.ts")>("../../src/server/model-compat.ts");
    const fetchPage = vi.fn().mockResolvedValueOnce(new Response("unrecognized")).mockResolvedValueOnce(new Response("| Responses | `v1/responses` | Supported |\n## Supported features\n- structured_outputs"));
    vi.stubGlobal("fetch",fetchPage);
    expect((await fetchOpenAIModelCompat("gpt-10-sol")).compatible).toBe(true);
    expect(fetchPage).toHaveBeenCalledTimes(2);
    fetchPage.mockRejectedValue(new Error("offline"));
    expect((await fetchOpenAIModelCompat("gpt-10-sol")).reason).toContain("offline");
  });
});
