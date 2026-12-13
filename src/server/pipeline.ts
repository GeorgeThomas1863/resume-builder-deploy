import type { AiResume, SubmitProgressEvent, SubmitRequest } from "../shared/resume-types.ts";
import { buildMessageInput, buildScreenerMessageInput, buildSchema } from "./messages.ts";
import type { Message } from "./messages.ts";
import { runSendToAI } from "./ai.ts";
import type { AiRequest } from "./ai.ts";
import { formatSeconds, logPassCost, logRunCost } from "./ai-cost.ts";
import type { PassRecord } from "./ai-cost.ts";
import { describeSafeFailure } from "./safe-error.ts";

export type ReportProgress = (event: SubmitProgressEvent) => void;
type Run = { request: SubmitRequest; report: ReportProgress; passes: PassRecord[] };

export async function generateResume(request: SubmitRequest, report: ReportProgress): Promise<AiResume> {
  const run: Run = { request, report, passes: [] };
  const builderRequest = await buildBuilderRequest(request);
  reportProgress(run, `Writing a tailored draft with ${request.modelType}…`);
  const draftText = await runTimedPass(run, builderRequest, "builder");
  const draft = parseResumeJSON(draftText, "Resume builder");
  const resume = await screenDraft(run, builderRequest.messageInput, draftText, draft);
  logRunCost(run.passes);
  return resume;
}

async function buildBuilderRequest(request: SubmitRequest): Promise<AiRequest> {
  const { resumeText, jobInput, verbose, aiType, modelType } = request;
  return {
    aiType, modelType,
    messageInput: await buildMessageInput(resumeText, jobInput, verbose),
    schema: buildSchema(aiType, false, verbose),
  };
}

function reportProgress(run: Run, message: string): void {
  run.report({ type: "progress", message });
}

async function runTimedPass(run: Run, request: AiRequest, pass: PassRecord["pass"]): Promise<string> {
  const startedAt = Date.now();
  const { text, usage } = await runSendToAI(request);
  const record = { pass, model: request.modelType, elapsedMs: Date.now() - startedAt, usage };
  run.passes.push(record);
  logPassCost(record);
  return text;
}

function parseResumeJSON(text: string, context: string): AiResume {
  const cleanedText = text.replace(/^```json\s*/i, "").replace(/^```\s*/i, "").replace(/\s*```$/, "").trim();
  let value: unknown;
  try {
    value = JSON.parse(cleanedText);
  } catch {
    // JSON parser errors can contain private model output.
    throw new Error(`${context} returned invalid JSON`);
  }
  assertRequiredFields(value, context);
  return value;
}

async function screenDraft(run: Run, messages: Message[], draftText: string, draft: AiResume): Promise<AiResume> {
  const { request } = run;
  reportProgress(run, `First draft done in ${formatSeconds(run.passes[0]!.elapsedMs)}. Checking it against the job with ${request.screenerModelType}…`);
  let screenedText: string;
  try {
    const screenerRequest = await buildScreenerRequest(request, messages, draftText);
    screenedText = await runTimedPass(run, screenerRequest, "screener");
  } catch (error) {
    console.error(`Resume screener pass failed; returning builder draft: ${describeSafeFailure(error, request)}`);
    reportProgress(run, "The checking pass failed, so you are getting the first draft.");
    return stripAudit(draft);
  }
  return resolveScreenedResume(run, screenedText, draft);
}

function assertRequiredFields(value: unknown, context: string): asserts value is AiResume {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error(`${context} returned invalid resume fields`);
  const resume = value as Record<string, unknown>;
  if (typeof resume.summary !== "string") throw new Error(`${context} returned invalid resume fields`);
  for (const field of ["experience", "skills", "education"]) {
    if (!Array.isArray(resume[field])) throw new Error(`${context} returned invalid resume fields`);
  }
}

async function buildScreenerRequest(request: SubmitRequest, messages: Message[], draftText: string): Promise<AiRequest> {
  const { screenerAiType, screenerModelType, verbose } = request;
  return {
    aiType: screenerAiType, modelType: screenerModelType,
    messageInput: await buildScreenerMessageInput(messages, draftText, verbose),
    schema: buildSchema(screenerAiType, true, verbose),
  };
}

function stripAudit(resume: AiResume): AiResume {
  const { audit: _audit, ...result } = resume;
  return result;
}

function resolveScreenedResume(run: Run, text: string, draft: AiResume): AiResume {
  let screened: AiResume & { audit: string };
  try {
    screened = parseScreenedResume(text);
  } catch {
    console.warn("Resume screener returned invalid JSON or missing audit; returning builder draft");
    reportProgress(run, "The checking pass sent back unusable data, so you are getting the first draft.");
    return stripAudit(draft);
  }
  reportProgress(run, `Check done in ${formatSeconds(run.passes[1]!.elapsedMs)}. Building your Word file…`);
  run.report({ type: "audit", audit: screened.audit });
  return stripAudit(screened);
}

function parseScreenedResume(text: string): AiResume & { audit: string } {
  const screened = parseResumeJSON(text, "Resume screener");
  if (typeof screened.audit !== "string") throw new Error("Missing audit");
  return screened as AiResume & { audit: string };
}
