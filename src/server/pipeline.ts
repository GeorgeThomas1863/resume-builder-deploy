import type { AiResume, SubmitRequest } from "../shared/resume-types.ts";
import { SCREENER_MIN_TOKENS } from "../shared/models.ts";
import { buildMessageInput, buildScreenerMessageInput, buildSchema } from "./messages.ts";
import type { Message } from "./messages.ts";
import { runSendToAI } from "./ai.ts";
import type { AiRequest } from "./ai.ts";
import { describeSafeFailure } from "./safe-error.ts";

export async function generateResume(request: SubmitRequest): Promise<AiResume> {
  const builderRequest = await buildBuilderRequest(request);
  const draftText = await runTimedPass(builderRequest, "builder");
  const draft = parseResumeJSON(draftText, "Resume builder");
  return screenDraft(request, builderRequest.messageInput, draftText, draft);
}

async function buildBuilderRequest(request: SubmitRequest): Promise<AiRequest> {
  const { resumeText, jobInput, verbose, aiType, modelType, maxTokens, temperature, serviceTier } = request;
  return {
    aiType, modelType, maxTokens, temperature, serviceTier,
    messageInput: await buildMessageInput(resumeText, jobInput, verbose),
    schema: buildSchema(aiType, false, verbose),
  };
}

async function runTimedPass(request: AiRequest, pass: "builder" | "screener"): Promise<string> {
  const startedAt = Date.now();
  const text = await runSendToAI(request);
  console.log(`Resume ${pass} pass completed in ${Date.now() - startedAt}ms`);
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

async function screenDraft(request: SubmitRequest, messages: Message[], draftText: string, draft: AiResume): Promise<AiResume> {
  let screenedText: string;
  try {
    const screenerRequest = await buildScreenerRequest(request, messages, draftText);
    screenedText = await runTimedPass(screenerRequest, "screener");
  } catch (error) {
    console.error(`Resume screener pass failed; returning builder draft: ${describeSafeFailure(error, request)}`);
    return stripAudit(draft);
  }
  return resolveScreenedResume(screenedText, draft);
}

function assertRequiredFields(value: unknown, context: string): asserts value is AiResume {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error(`${context} returned invalid resume fields`);
  const resume = value as Record<string, unknown>;
  if (typeof resume.summary !== "string" || typeof resume.name !== "string") throw new Error(`${context} returned invalid resume fields`);
  for (const field of ["experience", "skills", "education", "contact"]) {
    if (!Array.isArray(resume[field])) throw new Error(`${context} returned invalid resume fields`);
  }
}

async function buildScreenerRequest(request: SubmitRequest, messages: Message[], draftText: string): Promise<AiRequest> {
  const { screenerAiType, screenerModelType, maxTokens, temperature, serviceTier, verbose } = request;
  return {
    aiType: screenerAiType, modelType: screenerModelType,
    maxTokens: Math.max(maxTokens, SCREENER_MIN_TOKENS), temperature, serviceTier,
    messageInput: await buildScreenerMessageInput(messages, draftText, verbose),
    schema: buildSchema(screenerAiType, true, verbose),
  };
}

function stripAudit(resume: AiResume): AiResume {
  const { audit: _audit, ...result } = resume;
  return result;
}

function resolveScreenedResume(text: string, draft: AiResume): AiResume {
  try {
    const screened = parseResumeJSON(text, "Resume screener");
    if (typeof screened.audit !== "string") throw new Error("Missing audit");
    return stripAudit(screened);
  } catch {
    console.warn("Resume screener returned invalid JSON or missing audit; returning builder draft");
    return stripAudit(draft);
  }
}
