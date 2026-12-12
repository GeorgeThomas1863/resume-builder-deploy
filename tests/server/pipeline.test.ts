import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { SubmitRequest } from "../../src/shared/resume-types.ts";
vi.mock("../../src/server/ai.ts", () => ({ runSendToAI: vi.fn() }));
import { runSendToAI } from "../../src/server/ai.ts";
import { generateResume } from "../../src/server/pipeline.ts";
const send = vi.mocked(runSendToAI);
const request: SubmitRequest = { resumeText: "PRIVATE_SUBMITTED_RESUME", jobInput: "PRIVATE_JOB", aiType: "local", modelType: "builder", screenerAiType: "chatgpt", screenerModelType: "screen", serviceTier: "priority", maxTokens: 1000, temperature: 0.2, verbose: true };
const draft = { name: "Jane Doe", contact: ["jane@example.test"], summary: "draft", experience: [], education: [], skills: [], targetCompany: "Acme", targetTitle: "Engineer" };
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
it("returns screened JSON, strips audit and threads source tags, verbose and token minimum", async () => {
  send.mockResolvedValueOnce(JSON.stringify(draft)).mockResolvedValueOnce('```json\n' + JSON.stringify({ ...draft, summary: "final", audit: request.resumeText }) + '\n```');
  await expect(generateResume(request)).resolves.toEqual({ ...draft, summary: "final" });
  const screener = send.mock.calls[1]![0];
  expect(screener).toMatchObject({ aiType: "chatgpt", modelType: "screen", maxTokens: 16000 });
  expect(screener.messageInput[1]!.content).toContain(`<default_resume>${request.resumeText}</default_resume>`);
  expect(screener.messageInput[1]!.content).toContain("<draft_resume>");
  expect(JSON.stringify(screener.schema)).toContain('"scope"');
});
it("preserves a larger screener budget", async () => {
  send.mockResolvedValueOnce(JSON.stringify(draft)).mockResolvedValueOnce(JSON.stringify({ ...draft, audit: "ok" }));
  await generateResume({ ...request, maxTokens: 50000 });
  expect(send.mock.calls[1]![0].maxTokens).toBe(50000);
});
it("accepts a fenced builder draft and strips its audit on fallback", async () => {
  send.mockResolvedValueOnce('```\n' + JSON.stringify({ ...draft, audit: request.resumeText }) + '\n```').mockRejectedValueOnce(new Error("unavailable"));
  await expect(generateResume(request)).resolves.toEqual(draft);
});
it("falls back by name on screener exceptions without logging echoed source", async () => {
  send.mockResolvedValueOnce(JSON.stringify(draft)).mockRejectedValueOnce(new Error(request.resumeText));
  await expect(generateResume(request)).resolves.toEqual(draft);
  expect(console.error).toHaveBeenCalledWith(expect.stringContaining("Resume screener pass failed; returning builder draft:"));
});
for (const output of ["not json", JSON.stringify(draft), JSON.stringify({ ...draft, audit: 3 }), JSON.stringify({ ...draft, contact: null, audit: "ok" })]) {
  it("falls back by name for invalid screener data: " + output, async () => {
    send.mockResolvedValueOnce(JSON.stringify(draft)).mockResolvedValueOnce(output);
    await expect(generateResume(request)).resolves.toEqual(draft);
    expect(console.warn).toHaveBeenCalledWith(expect.stringContaining("Resume screener returned invalid"));
  });
}
for (const output of ["not json", "null", "[]", ...buildInvalidDrafts()]) {
  it("rejects invalid builder data without screening: " + output, async () => {
    send.mockResolvedValueOnce(output);
    await expect(generateResume(request)).rejects.toThrow("Resume builder");
    expect(send).toHaveBeenCalledTimes(1);
  });
}
it("propagates builder failures without logging their contents", async () => {
  send.mockRejectedValueOnce(new Error(request.resumeText));
  await expect(generateResume(request)).rejects.toThrow();
});
function buildInvalidDrafts(): string[] {
  const outputs: string[] = [];
  for (const key of ["summary", "experience", "skills", "education", "contact", "name"]) outputs.push(JSON.stringify({ ...draft, [key]: null }));
  return outputs;
}

it.each([false, true])("logs safe screener diagnostics, status on cause=%s", async onCause => {
  const error = new Error(`chatgpt request failed for screen: ${request.resumeText}`, {
    cause: onCause ? { status: 429 } : undefined,
  });
  if (!onCause) Object.assign(error, { status: 429 });
  send.mockResolvedValueOnce(JSON.stringify(draft)).mockRejectedValueOnce(error);
  await expect(generateResume(request)).resolves.toEqual(draft);
  expect(console.error).toHaveBeenCalledWith("Resume screener pass failed; returning builder draft: Error status=429; chatgpt request failed for screen");
});
