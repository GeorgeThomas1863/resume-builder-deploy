import type { Provider } from "../shared/models.ts";
import type { AiResume, MetadataTemplate, SubmitEvent, SubmitRequest, SubmitResponse } from "../shared/resume-types.ts";
import { loadStoredResume } from "./resume-input.ts";
import { maskPersonalDetails, restorePersonalDetails } from "./personal-details.ts";
import type { PersonalDetails, Placeholder } from "./personal-details.ts";
import { buildResumeDocx } from "./resume-docx.ts";
import { applyDocxMetadata, resolveEditingTime } from "./docx-metadata.ts";
import type { EditingTime } from "./docx-metadata.ts";
import { buildResumeFileName, numberRepeatDownload } from "./filename.ts";
import { downloadBlob } from "./download.ts";
import { displayLoading, displayLoadingStep, displayResult, displayStartError } from "./loading.ts";
import { readEventStream } from "./event-stream.ts";

type AuthorChoice = { inject: boolean; docxAuthor: string | null };
type Submission = { request: SubmitRequest; editingTime: EditingTime; author: AuthorChoice; personal: PersonalDetails; placeholders: Placeholder[] };
const LOADING_HEADLINE = "Fixing your garbage";
const LOADING_OPTIONS = {
  subtitle: "Usually takes 60-90 seconds total inshaAllah.",
  stages: ["Writing a tailored first draft", "Checking it against the job reqs", "Building your finished resume"],
};
const EMPTY_METADATA_TEMPLATE: MetadataTemplate = { coreXml: null, appXml: null };
let isSubmitting = false;

export async function submitResume(): Promise<void> {
  if (isSubmitting) return;
  const submission = validateSubmission();
  if (!submission) return;
  isSubmitting = true;
  displayLoading(LOADING_HEADLINE, LOADING_OPTIONS);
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
    const editingTime = resolveEditingTime(readCheckbox("editing-time-checkbox"), readValue("editing-minutes-input"));
    return readStoredSubmission(jobInput, editingTime);
  } catch (error) {
    displayStartError(readErrorMessage(error));
    return;
  }
}

function readStoredSubmission(jobInput: string, editingTime: EditingTime): Submission | undefined {
  const storedResume = loadStoredResume();
  if (!storedResume) {
    alert("You forgot to upload a resume. Please upload a resume and try again.");
    return;
  }
  const { personal } = storedResume;
  const author = { inject: readCheckbox("author-name-checkbox"), docxAuthor: storedResume.docxAuthor };
  const masked = maskPersonalDetails(storedResume.text, personal);
  return { request: buildSubmitRequest(jobInput, masked.text), editingTime, author, personal, placeholders: masked.placeholders };
}

function buildSubmitRequest(jobInput: string, resumeText: string): SubmitRequest {
  return {
    resumeText,
    jobInput,
    aiType: readValue("ai-type-select") as Provider,
    modelType: readValue("model-select"),
    screenerAiType: readValue("screener-ai-type-select") as Provider,
    screenerModelType: readValue("screener-model-select"),
    verbose: readCheckbox("verbose-checkbox"),
  };
}

async function generateAndDownloadResume(submission: Submission): Promise<void> {
  let resume: AiResume;
  try {
    resume = restorePersonalDetails(await requestGeneratedResume(submission), submission.placeholders);
  } catch (error) {
    displayResult(readErrorMessage(error), false);
    return;
  }
  try {
    const { blob, fileName } = await buildAndDownloadResume(resume, submission);
    displayResult(`Success — downloaded ${fileName}`, true, () => downloadBlob(blob, fileName));
  } catch (error) {
    displayResult(`Resume build failed: ${readErrorMessage(error)}`, false);
  }
}

async function requestGeneratedResume({ request }: Submission): Promise<AiResume> {
  const response = await postSubmitRequest(request);
  if (!response.ok) {
    const data = await readSubmitResponse(response);
    throw new Error(readServerError(data, `Run failed: server error (${response.status})`));
  }
  return readEventStream<SubmitEvent, AiResume>(response, "Resume build failed", handleSubmitEvent);
}

function handleSubmitEvent(event: SubmitEvent): AiResume | undefined {
  if (event.type === "error") throw new Error(event.error || "Resume build failed");
  if (event.type === "done") return event.resume;
  displayLoadingStep(event.message);
  return undefined;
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

async function readSubmitResponse(response: Response): Promise<SubmitResponse> {
  try {
    return await response.json() as SubmitResponse;
  } catch (error) {
    throw new Error(`Run failed: server error (${response.status})`, { cause: error });
  }
}

function readServerError(data: SubmitResponse, fallback: string): string {
  return data && "error" in data && typeof data.error === "string" && data.error ? data.error : fallback;
}

async function buildAndDownloadResume(resume: AiResume, { request, editingTime, author, personal }: Submission): Promise<{ blob: Blob; fileName: string }> {
  const blob = await buildResumeDocx(resume, personal, request.verbose);
  const template = await fetchMetadataTemplate();
  const authorName = pickAuthorName(author, personal.name);
  const stampedBlob = await applyDocxMetadata(blob, { template, editingTime, authorName });
  const fileName = numberRepeatDownload(buildResumeFileName(resume.targetCompany, resume.targetTitle, personal.name));
  downloadBlob(stampedBlob, fileName);
  return { blob: stampedBlob, fileName };
}

// A Word upload's own last editor or author wins; PDFs and nameless Word files use the name on the resume
function pickAuthorName({ inject, docxAuthor }: AuthorChoice, resumeName: string): string | null {
  if (!inject) return null;
  return docxAuthor ?? resumeName;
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
