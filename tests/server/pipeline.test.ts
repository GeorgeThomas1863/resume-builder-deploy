import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { SubmitRequest } from "../../src/shared/resume-types.ts";
vi.mock("../../src/server/ai.ts", () => ({ runSendToAI: vi.fn() }));
import { runSendToAI } from "../../src/server/ai.ts";
import type { AiResult, TokenUsage } from "../../src/server/ai.ts";
import { generateResume } from "../../src/server/pipeline.ts";
const send = vi.mocked(runSendToAI);
const report = vi.fn();
const request: SubmitRequest = { resumeText: "PRIVATE_SUBMITTED_RESUME", jobInput: "PRIVATE_JOB", aiType: "local", modelType: "builder", screenerAiType: "chatgpt", screenerModelType: "screen", verbose: true };
const draft = { summary: "draft", experience: [], education: [], skills: [], targetCompany: "Acme", targetTitle: "Engineer" };
beforeEach(() => {
  vi.resetAllMocks();
  for (const method of ["log", "warn", "error", "info", "debug"] as const) vi.spyOn(console, method).mockImplementation(() => {});
});
afterEach(() => {
  for (const method of ["log", "warn", "error", "info", "debug"] as const) {
    const calls = JSON.stringify(vi.mocked(console[method]).mock.calls);
    expect(calls).not.toContain(request.resumeText);
    expect(calls).not.toContain(request.jobInput);
  }
  vi.restoreAllMocks();
});
it("returns screened JSON, strips audit and threads source tags and verbose", async () => {
  send.mockResolvedValueOnce(reply(JSON.stringify(draft))).mockResolvedValueOnce(reply('```json\n' + JSON.stringify({ ...draft, summary: "final", audit: "Added Kubernetes" }) + '\n```'));
  await expect(generateResume(request, report)).resolves.toEqual({ ...draft, summary: "final" });
  const screener = send.mock.calls[1]![0];
  expect(screener).toMatchObject({ aiType: "chatgpt", modelType: "screen" });
  expect(screener.messageInput[1]!.content).toContain(`<default_resume>${request.resumeText}</default_resume>`);
  expect(screener.messageInput[1]!.content).toContain("<draft_resume>");
  expect(JSON.stringify(screener.schema)).toContain('"scope"');
});
it("accepts a fenced builder draft and strips its audit on fallback", async () => {
  send.mockResolvedValueOnce(reply('```\n' + JSON.stringify({ ...draft, audit: request.resumeText }) + '\n```')).mockRejectedValueOnce(new Error("unavailable"));
  await expect(generateResume(request, report)).resolves.toEqual(draft);
  expect(report).toHaveBeenLastCalledWith({ type: "progress", message: "The checking pass failed, so you are getting the first draft." });
});
it("reports each step in order and never sends the screener's findings", async () => {
  send.mockResolvedValueOnce(reply(JSON.stringify(draft))).mockResolvedValueOnce(reply(JSON.stringify({ ...draft, audit: "WEAK summary: fixed" })));
  await generateResume(request, report);
  const events = report.mock.calls.map(call => call[0]);
  expect(events).toEqual([
    { type: "progress", message: "Writing a tailored draft with builder…" },
    { type: "progress", message: expect.stringMatching(/^First draft done in \d+s\. Checking it against the job with screen…$/) },
    { type: "progress", message: expect.stringMatching(/^Check done in \d+s\. Building your Word file…$/) },
  ]);
  expect(JSON.stringify(events)).not.toContain("WEAK summary");
});
it("logs tokens and cost for each pass and the run total", async () => {
  const usage = { inputTokens: 1_000_000, cachedInputTokens: 0, cacheWriteTokens: 0, outputTokens: 100_000 };
  const priced = { ...request, aiType: "chatgpt" as const, modelType: "gpt-6.1-terra", screenerModelType: "gpt-6.2-sol" };
  send.mockResolvedValueOnce(reply(JSON.stringify(draft), usage)).mockResolvedValueOnce(reply(JSON.stringify({ ...draft, audit: "ok" }), usage));
  await generateResume(priced, report);
  const logs = JSON.stringify(vi.mocked(console.log).mock.calls);
  expect(logs).toContain("builder pass on gpt-6.1-terra");
  expect(logs).toContain("$1.5000");
  expect(logs).toContain("screener pass on gpt-6.2-sol");
  expect(logs).toContain("$3.0000");
  expect(logs).toContain("run total: 2 AI pass(es)");
  expect(logs).toContain("$4.5000");
});
function reply(text: string, usage?: TokenUsage): AiResult {
  return { text, usage };
}
it("falls back by name on screener exceptions without logging echoed source", async () => {
  send.mockResolvedValueOnce(reply(JSON.stringify(draft))).mockRejectedValueOnce(new Error(request.resumeText));
  await expect(generateResume(request, report)).resolves.toEqual(draft);
  expect(console.error).toHaveBeenCalledWith(expect.stringContaining("Resume screener pass failed; returning builder draft:"));
});
for (const output of ["not json", JSON.stringify(draft), JSON.stringify({ ...draft, audit: 3 }), JSON.stringify({ ...draft, education: null, audit: "ok" })]) {
  it("falls back by name for invalid screener data: " + output, async () => {
    send.mockResolvedValueOnce(reply(JSON.stringify(draft))).mockResolvedValueOnce(reply(output));
    await expect(generateResume(request, report)).resolves.toEqual(draft);
    expect(console.warn).toHaveBeenCalledWith(expect.stringContaining("Resume screener returned invalid"));
  });
}
for (const output of ["not json", "null", "[]", ...buildInvalidDrafts()]) {
  it("rejects invalid builder data without screening: " + output, async () => {
    send.mockResolvedValueOnce(reply(output));
    await expect(generateResume(request, report)).rejects.toThrow("Resume builder");
    expect(send).toHaveBeenCalledTimes(1);
  });
}
it("propagates builder failures without logging their contents", async () => {
  send.mockRejectedValueOnce(new Error(request.resumeText));
  await expect(generateResume(request, report)).rejects.toThrow();
});
function buildInvalidDrafts(): string[] {
  const outputs: string[] = [];
  for (const key of ["summary", "experience", "skills", "education"]) outputs.push(JSON.stringify({ ...draft, [key]: null }));
  return outputs;
}

it.each([false, true])("logs safe screener diagnostics, status on cause=%s", async onCause => {
  const error = new Error(`chatgpt request failed for screen: ${request.resumeText}`, {
    cause: onCause ? { status: 429 } : undefined,
  });
  if (!onCause) Object.assign(error, { status: 429 });
  send.mockResolvedValueOnce(reply(JSON.stringify(draft))).mockRejectedValueOnce(error);
  await expect(generateResume(request, report)).resolves.toEqual(draft);
  expect(console.error).toHaveBeenCalledWith("Resume screener pass failed; returning builder draft: Error status=429; chatgpt request failed for screen");
});
