import type { Request, Response } from "express";
import { PROVIDERS, SERVICE_TIERS, MAX_TOKENS_RANGE, TEMPERATURE_RANGE, isOfferedModel } from "../shared/models.ts";
import type { SubmitRequest } from "../shared/resume-types.ts";
import { getModelLineup } from "./model-lineup.ts";
import { generateResume } from "./pipeline.ts";
import { describeSafeFailure } from "./safe-error.ts";

export async function submitResumeController(req: Request, res: Response): Promise<void> {
  let request: SubmitRequest;
  try {
    request = validateRequest(req.body ?? {});
  } catch (error) {
    res.status(400).json({ success: false, error: describeError(error) });
    return;
  }
  await generateAndRespond(request, res);
}

function validateRequest(body: Record<string, unknown>): SubmitRequest {
  requireText(body.jobInput, "jobInput");
  requireText(body.resumeText, "resumeText");
  const screenerAiType = body.screenerAiType || body.aiType;
  requireProvider(body.aiType, "aiType");
  requireProvider(screenerAiType, "screenerAiType");
  requireModel(body.aiType, body.modelType, "modelType");
  const screenerModelType = body.screenerModelType || body.modelType;
  requireModel(screenerAiType, screenerModelType, "screenerModelType");
  requireOptions(body);
  return {
    jobInput: body.jobInput, resumeText: body.resumeText,
    aiType: body.aiType, modelType: body.modelType,
    screenerAiType, screenerModelType,
    serviceTier: body.serviceTier, maxTokens: body.maxTokens, temperature: body.temperature,
    verbose: body.verbose === true,
  } as SubmitRequest;
}

function requireText(value: unknown, field: string): asserts value is string {
  if (typeof value !== "string" || !value.trim()) throw new Error(`${field} is required`);
}

function requireProvider(value: unknown, field: string): void {
  for (const provider of PROVIDERS) if (provider.value === value) return;
  throw new Error(`${field} must be chatgpt, claude or local`);
}

function requireModel(provider: unknown, value: unknown, field: string): void {
  requireText(value, field);
  if (!isOfferedModel(String(provider), value, getModelLineup())) throw new Error(`${field} is not an offered model`);
}

function requireOptions(body: Record<string, unknown>): void {
  if (!isServiceTier(body.serviceTier)) throw new Error("serviceTier must be priority, default or flex");
  const { maxTokens, temperature } = body;
  if (typeof maxTokens !== "number" || !Number.isInteger(maxTokens) || maxTokens < MAX_TOKENS_RANGE.min || maxTokens > MAX_TOKENS_RANGE.max) {
    throw new Error(`maxTokens must be an integer from ${MAX_TOKENS_RANGE.min} to ${MAX_TOKENS_RANGE.max}`);
  }
  if (typeof temperature !== "number" || !Number.isFinite(temperature) || temperature < TEMPERATURE_RANGE.min || temperature > TEMPERATURE_RANGE.max) {
    throw new Error(`temperature must be a number from ${TEMPERATURE_RANGE.min} to ${TEMPERATURE_RANGE.max}`);
  }
}

function isServiceTier(value: unknown): boolean {
  for (const tier of SERVICE_TIERS) {
    if (tier.value === value) return true;
  }
  return false;
}

async function generateAndRespond(request: SubmitRequest, res: Response): Promise<void> {
  try {
    const resume = await generateResume(request);
    res.json({ success: true, resume });
  } catch (error) {
    const reason = redactInput(describeError(error), request);
    console.error(`[submit] Failed to generate resume: ${describeSafeFailure(error, request)}`);
    res.status(500).json({ success: false, error: `Failed to generate resume: ${reason}` });
  }
}

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : "Unknown error";
}

function redactInput(message: string, request: SubmitRequest): string {
  return message.split(request.resumeText).join("[resumeText]").split(request.jobInput).join("[jobInput]");
}
