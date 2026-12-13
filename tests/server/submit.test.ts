import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import type { Server } from "node:http";
import { loadConfig } from "../../src/server/config.ts";
import { createApp } from "../../src/server/create-app.ts";
import { generateResume } from "../../src/server/pipeline.ts";
import { logSentData } from "../../src/server/debug-log.ts";

// The temporary debug log prints everything sent to the browser; these tests check the logging that stays.
vi.mock("../../src/server/debug-log.ts", () => ({ logSentData: vi.fn(), configureSentDataLog: vi.fn() }));
vi.mock("../../src/server/pipeline.ts", async importOriginal => ({ ...await importOriginal<typeof import("../../src/server/pipeline.ts")>(), generateResume: vi.fn() }));
const valid = { jobInput: "Job", resumeText: "PRIVATE RESUME CONTENT", aiType: "chatgpt", modelType: "gpt-5.4-nano", verbose: false };
let server: Server;
let base: string;
let cookie: string;

beforeAll(async () => {
  const app = createApp(loadConfig({ PORT: "3999", SESSION_SECRET: "test", PW: "site", ADMIN_PW: "admin", MODEL_LINEUP_PATH: ".Codex/.tmp/absent-lineup.json" }));
  server = app.listen(0, "127.0.0.1");
  await new Promise<void>(resolve => server.once("listening", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Missing test address");
  base = `http://127.0.0.1:${address.port}`;
  const login = await fetch(base + "/site-auth-route", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ pw: "site" }) });
  cookie = login.headers.get("set-cookie")!.split(";")[0]!;
});
afterAll(() => new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())));
beforeEach(() => vi.clearAllMocks());

const cases: [Record<string, unknown>, string][] = [
  [{ jobInput: " " }, "jobInput is required"],
  [{ resumeText: null }, "resumeText is required"],
  [{ aiType: "other" }, "aiType must be chatgpt, claude or local"],
  [{ screenerAiType: "other" }, "screenerAiType must be chatgpt, claude or local"],
  [{ modelType: " " }, "modelType is required"],
  [{ modelType: "unknown" }, "modelType is not an offered model"],
  [{ screenerModelType: " " }, "screenerModelType is required"],
  [{ screenerModelType: "unknown" }, "screenerModelType is not an offered model"],
];
it.each(cases)("rejects %j with %s", async (patch, error) => {
  const response = await submit(patch);
  expect(response.status).toBe(400);
  expect(await response.json()).toEqual({ success: false, error });
  expect(generateResume).not.toHaveBeenCalled();
});
it("streams progress then the resume, and defaults screener fields", async () => {
  const logs = [vi.spyOn(console, "log"), vi.spyOn(console, "warn"), vi.spyOn(console, "error")];
  vi.mocked(generateResume).mockImplementationOnce(async (_request, report) => {
    report({ type: "progress", message: "Writing a tailored draft" });
    report({ type: "audit", audit: "Fixed the summary" });
    return { summary: "Test" } as never;
  });
  const response = await submit({});
  expect(response.status).toBe(200);
  expect(response.headers.get("content-type")).toContain("application/x-ndjson");
  expect(response.headers.get("x-accel-buffering")).toBe("no");
  const events = [
    { type: "progress", message: "Writing a tailored draft" },
    { type: "audit", audit: "Fixed the summary" },
    { type: "done", resume: { summary: "Test" } },
  ];
  expect(await readEvents(response)).toEqual(events);
  expect(generateResume).toHaveBeenCalledWith({ ...valid, screenerAiType: valid.aiType, screenerModelType: valid.modelType }, expect.any(Function));
  for (const event of events) expect(logSentData).toHaveBeenCalledWith("/submit", event);
  for (const log of logs) {
    expect(JSON.stringify(log.mock.calls)).not.toContain(valid.resumeText);
    log.mockRestore();
  }
});
it("streams failure detail without logging private input echoed by an error", async () => {
  const spy = vi.spyOn(console, "error").mockImplementation(() => {});
  vi.mocked(generateResume).mockRejectedValueOnce(new Error(`provider failed: ${valid.resumeText}`));
  const response = await submit({});
  expect(await readEvents(response)).toEqual([{ type: "error", error: "Failed to generate resume: provider failed: [resumeText]" }]);
  expect(JSON.stringify(spy.mock.calls)).not.toContain(valid.resumeText);
  spy.mockRestore();
});
it.each(["escaped", "partial", "custom-name"])("logs safe diagnostics for %s provider errors", async variant => {
  const resumeText = 'Private Person\nEmail: private@example.test\nRole: "Engineer"';
  const echoes = {
    escaped: JSON.stringify(resumeText),
    partial: "private@example.test",
    "custom-name": "provider unavailable",
  };
  const error = new Error(`Provider failed: ${echoes[variant as keyof typeof echoes]}`);
  error.name = variant === "custom-name" ? "ProviderUnavailableError" : "Error";
  const logs = [vi.spyOn(console, "log").mockImplementation(() => {}), vi.spyOn(console, "warn").mockImplementation(() => {}), vi.spyOn(console, "error").mockImplementation(() => {})];
  try {
    vi.mocked(generateResume).mockRejectedValueOnce(error);
    const response = await submit({ resumeText });
    await readEvents(response);
    expect(logs[0]!.mock.calls).toEqual([]);
    expect(logs[1]!.mock.calls).toEqual([]);
    expect(logs[2]!.mock.calls).toEqual([[`[submit] Failed to generate resume: ${error.name}`]]);
  } finally {
    for (const log of logs) log.mockRestore();
  }
});
async function readEvents(response: Response): Promise<unknown[]> {
  const events: unknown[] = [];
  for (const line of (await response.text()).split("\n")) {
    if (line) events.push(JSON.parse(line));
  }
  return events;
}
async function submit(patch: Record<string, unknown>) {
  return fetch(base + "/submit", { method: "POST", headers: { "Content-Type": "application/json", Cookie: cookie }, body: JSON.stringify({ ...valid, ...patch }) });
}

it.each([false, true])("logs safe builder diagnostics, status on cause=%s", async onCause => {
  const error = new TypeError(`chatgpt request failed for gpt-5.4-nano: ${valid.resumeText}`, {
    cause: onCause ? { status: 503 } : undefined,
  });
  if (!onCause) Object.assign(error, { status: 503 });
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    vi.mocked(generateResume).mockRejectedValueOnce(error);
    await readEvents(await submit({}));
    expect(log).toHaveBeenCalledWith("[submit] Failed to generate resume: TypeError status=503; chatgpt request failed for gpt-5.4-nano");
  } finally {
    log.mockRestore();
  }
});
