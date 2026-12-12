import type { Provider, ServiceTier } from "../shared/models.ts";
import type { AiResume, MetadataTemplate, SubmitRequest, SubmitResponse } from "../shared/resume-types.ts";
import { loadStoredResume } from "./resume-input.ts";
import { buildResumeDocx } from "./resume-docx.ts";
import { applyDocxMetadata, resolveEditingMinutes } from "./docx-metadata.ts";
import { buildResumeFileName } from "./filename.ts";
import { downloadBlob } from "./download.ts";
import { displayLoading, displayResult } from "./loading.ts";

type Submission = { request: SubmitRequest; editingMinutes: number | null };
const EMPTY_METADATA_TEMPLATE: MetadataTemplate = { coreXml: null, appXml: null };
let isSubmitting = false;

export async function submitResume(): Promise<void> {
  if (isSubmitting) return;
  const submission = validateSubmission();
  if (!submission) return;
  isSubmitting = true;
  displayLoading();
  try {
    await generateAndDownloadResume(submission);
  } finally {
    isSubmitting = false;
  }
}

function validateSubmission(): Submission | undefined {
  const jobInput = readValue("paste-job-input").trim();
  if (!jobInput) {
    alert("You forgot to input a job description. Please paste it in the big stupid box and try again.");
    return;
  }
  try {
    const { value: editingMinutes } = resolveEditingMinutes(readValue("editing-minutes-input"));
    return readStoredSubmission(jobInput, editingMinutes);
  } catch (error) {
    displayResult(readErrorMessage(error), false);
    return;
  }
}

function readStoredSubmission(jobInput: string, editingMinutes: number | null): Submission | undefined {
  const storedResume = loadStoredResume();
  if (!storedResume) {
    alert("You forgot to upload a resume. Please upload a resume and try again.");
    return;
  }
  return { request: buildSubmitRequest(jobInput, storedResume.text), editingMinutes };
}

function buildSubmitRequest(jobInput: string, resumeText: string): SubmitRequest {
  return {
    resumeText,
    jobInput,
    aiType: readValue("ai-type-select") as Provider,
    modelType: readValue("model-select"),
    screenerAiType: readValue("screener-ai-type-select") as Provider,
    screenerModelType: readValue("screener-model-select"),
    serviceTier: readValue("priority-select") as ServiceTier,
    maxTokens: Number(readValue("max-tokens-input")),
    temperature: Number(readValue("temperature-input")),
    verbose: readCheckbox("verbose-checkbox"),
  };
}

async function generateAndDownloadResume({ request, editingMinutes }: Submission): Promise<void> {
  let resume: AiResume;
  try {
    resume = await requestGeneratedResume(request);
  } catch (error) {
    displayResult(readErrorMessage(error), false);
    return;
  }
  try {
    const fileName = await buildAndDownloadResume(resume, request.verbose, editingMinutes);
    displayResult(`Success — downloaded ${fileName}`, true);
  } catch (error) {
    displayResult(`Resume build failed: ${readErrorMessage(error)}`, false);
  }
}

async function requestGeneratedResume(request: SubmitRequest): Promise<AiResume> {
  const response = await postSubmitRequest(request);
  const data = await readSubmitResponse(response);
  if (!response.ok) throw new Error(readServerError(data, `Run failed: server error (${response.status})`));
  if (!data || !data.success || !data.resume) throw new Error(readServerError(data, "Resume build failed"));
  return data.resume;
}

async function postSubmitRequest(request: SubmitRequest): Promise<Response> {
  try {
    return await fetch("/submit", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(request),
    });
  } catch (error) {
    throw new Error("Run failed: could not reach the server", { cause: error });
  }
}

async function readSubmitResponse(response: Response): Promise<SubmitResponse | undefined> {
  try {
    return await response.json() as SubmitResponse;
  } catch (error) {
    if (!response.ok) throw new Error(`Run failed: server error (${response.status})`, { cause: error });
    throw new Error("Resume build failed", { cause: error });
  }
}

function readServerError(data: SubmitResponse | undefined, fallback: string): string {
  return data && "error" in data && typeof data.error === "string" && data.error ? data.error : fallback;
}

async function buildAndDownloadResume(resume: AiResume, verbose: boolean, editingMinutes: number | null): Promise<string> {
  const blob = await buildResumeDocx(resume, verbose);
  const template = await fetchMetadataTemplate();
  const stampedBlob = await applyDocxMetadata(blob, { template, editingMinutes, authorName: resume.name });
  const fileName = buildResumeFileName(resume.targetCompany, resume.targetTitle, resume.name);
  downloadBlob(stampedBlob, fileName);
  return fileName;
}

async function fetchMetadataTemplate(): Promise<MetadataTemplate> {
  try {
    const response = await fetch("/docx-metadata-template");
    if (!response.ok) throw new Error(`server error (${response.status})`);
    return await response.json() as MetadataTemplate;
  } catch (error) {
    console.warn(`Could not load DOCX metadata template, downloading without it: ${readErrorMessage(error)}`);
    return EMPTY_METADATA_TEMPLATE;
  }
}

function readValue(id: string): string {
  const input = document.getElementById(id) as HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement | null;
  if (!input) throw new Error(`Missing submission control: ${id}`);
  return input.value;
}

function readCheckbox(id: string): boolean {
  const input = document.getElementById(id) as HTMLInputElement | null;
  if (!input) throw new Error(`Missing submission control: ${id}`);
  return input.checked;
}

function readErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
