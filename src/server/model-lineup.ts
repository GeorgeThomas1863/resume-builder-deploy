import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import Anthropic from "@anthropic-ai/sdk";
import OpenAI from "openai";
import { checkAnthropicModelCompat, fetchOpenAIModelCompat } from "./model-compat.ts";

import { MODEL_LINES, DEFAULT_MODEL_LINEUP, MODEL_PROVIDER_LABELS } from "../shared/models.ts";
import type { LineupChange, LineupProviderError, LineupSkip, ModelLineup, ModelProvider, UpdateModelsResult } from "../shared/models.ts";
import type { Config } from "./config.ts";
import type { ModelInfo } from "./model-compat.ts";
export { MODEL_LINES, DEFAULT_MODEL_LINEUP };
type LineMap = Record<string, string | undefined>;
type MutableLineup = Record<ModelProvider, LineMap>;
type ParsedModel = { line: string; version: [number, number] };
type Candidate = ParsedModel & { id: string; createdAt: number; model: ModelInfo };
type Skip = LineupSkip;
type Change = LineupChange;
type ProviderError = LineupProviderError;
export type UpdateResult = UpdateModelsResult;
export type ReportProgress = (message: string) => void;
type LineupConfig = Pick<Config, "modelLineupPath" | "openaiApiKey" | "openaiApiBaseUrl" | "anthropicApiKey">;
let lineupConfig: LineupConfig | undefined;
const providers = Object.keys(MODEL_LINES) as ModelProvider[];

const OPENAI_ID_PATTERN = /^gpt-(\d+(?:\.\d+)?)-(astra|sol|terra|luna)$/;
const ANTHROPIC_ID_PATTERN = /^claude-(fable|opus|sonnet|haiku)-(\d+)(?:-(\d{1,2}))?(?:-\d{8})?$/;

const PROVIDER_TIMEOUT_MS = 30000;
const PROVIDER_MAX_RETRIES = 1;

const EXCLUDED_LIFECYCLES = new Set(["deprecated", "retired"]);

let currentLineup = cloneLineup(DEFAULT_MODEL_LINEUP);
let currentUpdatedAt: string | null = null;
let isLineupLoaded = false;
let isUpdateRunning = false;
// Only one update runs at a time (isUpdateRunning), so the running update's reporter can live here
// instead of being passed through every helper.
let reportProgress: ReportProgress = ignoreProgress;

export function getModelLineup() {
  ensureLineupLoaded();
  return currentLineup as ModelLineup;
}

export function getModelLineupUpdatedAt() {
  ensureLineupLoaded();
  return currentUpdatedAt;
}

export function loadModelLineup(config?: LineupConfig) {
  if (config) lineupConfig = config;
  const path = getLineupPath();
  try {
    const doc = JSON.parse(readFileSync(path, "utf8"));
    currentLineup = mergeStoredLineup(doc?.lineup);
    currentUpdatedAt = typeof doc?.updatedAt === "string" ? doc.updatedAt : null;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== "ENOENT") console.error("[model-lineup] failed to load stored lineup, using defaults:", describeError(err));
    currentLineup = cloneLineup(DEFAULT_MODEL_LINEUP);
    currentUpdatedAt = null;
  }
  isLineupLoaded = true;
  return currentLineup as ModelLineup;
}

export function getModelLine(provider: ModelProvider, modelId: unknown) { return parseModelId(provider, modelId)?.line ?? null; }

export async function pickLatestAnthropicModels() {
  ensureLineupLoaded();
  return selectLatestCandidates("anthropic", await collectAnthropicCandidates());
}

export async function pickLatestOpenAIModels() {
  ensureLineupLoaded();
  return selectLatestCandidates("openai", await collectOpenAICandidates());
}

export async function updateModelLineup(report: ReportProgress): Promise<UpdateResult> {
  ensureLineupLoaded();
  if (isUpdateRunning) return { success: false, message: "A model update is already running", code: 409 };
  isUpdateRunning = true;
  reportProgress = report;
  try {
    return await runLineupUpdate();
  } catch (err) {
    console.error("[model-lineup] update failed:", describeError(err));
    throw new Error(`Model lineup update failed: ${describeError(err)}`, { cause: err });
  } finally {
    isUpdateRunning = false;
    reportProgress = ignoreProgress;
  }
}

async function runLineupUpdate(): Promise<UpdateResult> {
  const nextLineup = cloneLineup(currentLineup);
  const errors: ProviderError[] = [];
  const skipped: Skip[] = [];
  for (const provider of providers) {
    reportProgress(`Checking ${MODEL_PROVIDER_LABELS[provider]}'s model list…`);
    const result = await fetchProviderLineup(provider);
    if (result.error) {
      errors.push(result.error);
      continue;
    }
    nextLineup[provider] = result.lineup;
    skipped.push(...result.skipped);
  }
  if (errors.length === providers.length) {
    return { success: false, message: "Could not reach either provider's model list", data: { errors } };
  }

  const changes = buildChanges(nextLineup);
  reportProgress("Saving the new model lineup…");
  const updatedAt = new Date().toISOString();
  storeLineup(nextLineup, updatedAt);
  currentLineup = nextLineup;
  currentUpdatedAt = updatedAt;

  return { success: true, message: buildMessage(changes, skipped, errors), data: { lineup: nextLineup, changes, skipped, errors, updatedAt } };
}

async function fetchProviderLineup(provider: ModelProvider) {
  try {
    const { ids, skipped } = await pickProviderModels(provider);
    return { lineup: { ...currentLineup[provider], ...ids }, skipped };
  } catch (err) {
    console.error(`[model-lineup] ${provider} model list failed:`, describeError(err));
    reportProgress(`${MODEL_PROVIDER_LABELS[provider]} failed: ${describeError(err)}`);
    return { error: { provider, message: describeError(err) } };
  }
}

async function selectLatestCandidates(provider: ModelProvider, byLine: Record<string, Candidate[]>) {
  reportProgress(`${MODEL_PROVIDER_LABELS[provider]}: found ${countCandidates(byLine)} model(s) in this app's model lines`);
  const ids: LineMap = {};
  const skipped: Skip[] = [];
  for (const line of Object.keys(byLine)) {
    const selection = await selectLineCandidate(provider, line, byLine[line]!);
    if (selection.id !== undefined) ids[line] = selection.id;
    skipped.push(...selection.skipped);
  }
  return { ids, skipped };
}

async function selectLineCandidate(provider: ModelProvider, line: string, candidates: Candidate[]) {
  const skipped: Skip[] = [];
  const label = `${MODEL_PROVIDER_LABELS[provider]} ${line}`;
  for (const candidate of candidates) {
    if (isNotNewerThanCurrent(provider, line, candidate.version)) {
      reportProgress(`${label}: ${currentLineup[provider][line]} is already the newest`);
      return { id: currentLineup[provider][line], skipped };
    }
    reportProgress(`${label}: testing ${candidate.id}…`);
    const compat = provider === "openai"
      ? await checkOpenAICompat(candidate.id) : checkAnthropicModelCompat(candidate.model);
    if (compat.compatible) {
      reportProgress(`${label}: ${candidate.id} works with this app, switching to it`);
      return { id: candidate.id, skipped };
    }
    const skip = buildSkip(provider, line, candidate.id, compat.reason);
    reportProgress(`${label}: ${candidate.id} does not work with this app (${skip.reason})`);
    skipped.push(skip);
  }
  return { id: undefined, skipped };
}

async function collectAnthropicCandidates() {
  const client = new Anthropic({ apiKey: requireProviderKey("anthropic", getLineupConfig().anthropicApiKey), timeout: PROVIDER_TIMEOUT_MS, maxRetries: PROVIDER_MAX_RETRIES });
  const byLine: Record<string, Candidate[]> = {};
  for await (const model of client.models.list({ limit: 1000 })) {
    if (!isAnthropicCandidate(model)) continue;
    const createdAt = parseCreatedAt(model.created_at);
    if (createdAt === null) continue;
    const { line, version } = parseModelId("anthropic", model.id)!;
    (byLine[line] ??= []).push({ id: model.id, line, createdAt, version, model });
  }
  for (const line of Object.keys(byLine)) byLine[line]!.sort(compareAnthropicCandidates);
  return byLine;
}

async function collectOpenAICandidates() {
  const client = new OpenAI({ apiKey: requireProviderKey("openai", getLineupConfig().openaiApiKey), baseURL: getLineupConfig().openaiApiBaseUrl, timeout: PROVIDER_TIMEOUT_MS, maxRetries: PROVIDER_MAX_RETRIES });
  const byLine: Record<string, Candidate[]> = {};
  for await (const model of client.models.list()) {
    const parsed = parseModelId("openai", model.id);
    if (!parsed || isPastDate((model as ModelInfo).shutdown_date)) continue;
    (byLine[parsed.line] ??= []).push({ id: model.id, line: parsed.line, version: parsed.version, createdAt: 0, model });
  }
  for (const line of Object.keys(byLine)) byLine[line]!.sort((a, b) => compareVersions(b.version, a.version));
  return byLine;
}

async function checkOpenAICompat(id: string) {
  try {
    return await fetchOpenAIModelCompat(id);
  } catch (err) {
    return { compatible: false, reason: `could not confirm: ${describeError(err)}` };
  }
}

function buildChanges(nextLineup: MutableLineup) {
  const changes: Change[] = [];
  for (const provider of providers) {
    for (const line of MODEL_LINES[provider]) {
      const from = currentLineup[provider][line] ?? null;
      const to = nextLineup[provider][line] ?? null;
      if (from !== to) changes.push({ provider, line, from, to });
    }
  }
  return changes;
}

function buildMessage(changes: Change[], skipped: Skip[], errors: ProviderError[]) {
  let message = "All models already newest";
  if (changes.length) {
    const parts = [];
    for (const change of changes) parts.push(`${change.line} ${change.from ?? "(none)"} -> ${change.to}`);
    message = `Updated ${changes.length} model${changes.length === 1 ? "" : "s"}: ${parts.join(", ")}`;
  }
  if (skipped.length) message += `; ${skipped.length} newer model${skipped.length === 1 ? "" : "s"} not switched`;
  if (errors.length) message += `; ${errors.length} provider${errors.length === 1 ? "" : "s"} failed`;
  return message;
}

function countCandidates(byLine: Record<string, Candidate[]>) {
  let count = 0;
  for (const line of Object.keys(byLine)) count += byLine[line]!.length;
  return count;
}

function ensureLineupLoaded() {
  if (!isLineupLoaded) loadModelLineup();
}

function mergeStoredLineup(stored: Partial<MutableLineup> | undefined) {
  const merged = cloneLineup(DEFAULT_MODEL_LINEUP);
  for (const provider of providers) {
    for (const line of MODEL_LINES[provider]) {
      const id = stored?.[provider]?.[line];
      if (isStoredIdNewerOrEqual(provider, line, id, merged[provider][line])) merged[provider][line] = id;
    }
  }
  return merged;
}

function isStoredIdNewerOrEqual(provider: ModelProvider, line: string, storedId: unknown, defaultId: unknown) {
  const storedParsed = parseModelId(provider, storedId);
  if (storedParsed?.line !== line) return false;
  const defaultParsed = parseModelId(provider, defaultId);
  return !defaultParsed || compareVersions(storedParsed.version, defaultParsed.version) >= 0;
}

function isNotNewerThanCurrent(provider: ModelProvider, line: string, version: [number, number]) {
  const currentParsed = parseModelId(provider, currentLineup[provider][line]);
  return currentParsed !== null && compareVersions(version, currentParsed.version) <= 0;
}

function isAnthropicCandidate(model: ModelInfo) {
  if (EXCLUDED_LIFECYCLES.has(model.lifecycle ?? "")) return false;
  const parsed = parseModelId("anthropic", model.id);
  if (!parsed) return false;
  return (model.line ?? parsed.line) === parsed.line;
}

function parseModelId(provider: ModelProvider, modelId: unknown): ParsedModel | null {
  if (typeof modelId !== "string") return null;
  if (provider === "openai") {
    const match = OPENAI_ID_PATTERN.exec(modelId);
    if (!match) return null;
    const [major, minor = "0"] = match[1]!.split(".");
    return { line: match[2]!, version: [Number(major), Number(minor)] };
  }
  if (provider === "anthropic") {
    const match = ANTHROPIC_ID_PATTERN.exec(modelId);
    if (!match) return null;
    return { line: match[1]!, version: [Number(match[2]), Number(match[3] ?? 0)] };
  }
  return null;
}

function compareAnthropicCandidates(a: Candidate, b: Candidate) { return (isNewerAnthropicCandidate(a, b) ? -1 : isNewerAnthropicCandidate(b, a) ? 1 : 0); }

function isNewerAnthropicCandidate(next: Candidate, prev: Candidate) {
  const versionDiff = compareVersions(next.version, prev.version);
  if (versionDiff !== 0) return versionDiff > 0;
  if (next.createdAt !== prev.createdAt) return next.createdAt > prev.createdAt;
  return hasDateSuffix(prev.id) && !hasDateSuffix(next.id);
}

function compareVersions(a: [number, number], b: [number, number]) { return (a[0] !== b[0] ? a[0] - b[0] : a[1] - b[1]); }

function parseCreatedAt(value: string | undefined) {
  const time = new Date(value ?? "").getTime();
  return Number.isFinite(time) && time > 0 ? time : null;
}

function isPastDate(value: string | number | null | undefined) {
  if (!value) return false;
  const time = typeof value === "number" ? value * 1000 : new Date(value).getTime();
  return Number.isFinite(time) && time < Date.now();
}

function hasDateSuffix(id: string) { return /-\d{8}$/.test(id); }

function buildSkip(provider: ModelProvider, line: string, id: string, reason: string | null | undefined): Skip { return ({ provider, line, id, reason: reason ?? "not compatible" }); }

function storeLineup(lineup: MutableLineup, updatedAt: string) {
  const path = getLineupPath();
  const tmpPath = `${path}.tmp`;
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(tmpPath, JSON.stringify({ lineup, updatedAt }, null, 2));
  renameSync(tmpPath, path);
}

function cloneLineup(lineup: ModelLineup | MutableLineup): MutableLineup { return ({ openai: { ...lineup.openai }, anthropic: { ...lineup.anthropic } }); }

function getLineupConfig(): LineupConfig {
  if (!lineupConfig) throw new Error("Model lineup has not been configured: call loadModelLineup(config) at startup");
  return lineupConfig;
}
function getLineupPath() { return getLineupConfig().modelLineupPath; }

function ignoreProgress(_message: string) {}

function describeError(error: unknown): string { return error instanceof Error ? error.message : String(error); }

function requireProviderKey(provider: ModelProvider, key: string | undefined): string {
  if (!key) throw new Error(`No API key configured for ${provider}`);
  return key;
}

function pickProviderModels(provider: ModelProvider) {
  return provider === "openai" ? pickLatestOpenAIModels() : pickLatestAnthropicModels();
}


