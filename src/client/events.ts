import { clearStoredResume, loadStoredResume, readResumeFile, saveStoredResume } from "./resume-input.ts";
import { refreshProviderModels } from "./model-select.ts";
import type { Provider } from "../shared/models.ts";
import { submitResume } from "./submit.ts";
import { requestModelUpdate } from "./update-models.ts";

export function bindMainEvents(): void {
  const display = document.getElementById("display-element");
  if (!display) throw new Error("Cannot bind main UI: display-element is missing");
  display.addEventListener("click", dispatchMainClick);
  display.addEventListener("change", dispatchMainChange);
}

export function restoreResumeUpload(): void {
  try {
    const resume = loadStoredResume();
    if (resume) showUploadedResume(resume.fileName);
  } catch (error) {
    showUploadError(error);
  }
}

export async function readSelectedResume(file: File): Promise<void> {
  const button = getInput<HTMLButtonElement>("upload-button");
  const status = getInput<HTMLSpanElement>("upload-status");
  status.textContent = "Uploading...";
  status.style.color = "";
  status.style.display = "inline";
  button.disabled = true;
  getInput<HTMLElement>("delete-resume-button").style.display = "none";
  try {
    const resume = await readResumeFile(file);
    saveStoredResume(resume);
    showUploadedResume(resume.fileName);
  } catch (error) {
    clearStoredResume();
    resetUploadRow();
    showUploadError(error);
  } finally {
    getInput<HTMLInputElement>("upload-file-input").value = "";
    button.disabled = false;
  }
}

export function deleteResume(): void {
  try {
    clearStoredResume();
    resetUploadRow();
  } catch (error) {
    showUploadError(error);
  }
}

export function toggleModelOptions(): void {
  const options = getInput<HTMLElement>("model-options-list-item");
  const toggle = getInput<HTMLElement>("model-options-toggle");
  const isExpanded = toggle.classList.toggle("expanded");
  options.classList.toggle("hidden", !isExpanded);
  toggle.setAttribute("aria-expanded", String(isExpanded));
  getInput<HTMLElement>("toggle-button").setAttribute("aria-expanded", String(isExpanded));
  options.style.borderBottom = isExpanded ? "1px solid rgba(209, 213, 219, 0.6)" : "none";
  options.style.borderTop = isExpanded ? "1px solid rgba(209, 213, 219, 0.6)" : "none";
  options.style.paddingBottom = isExpanded ? "2rem" : "0";
  options.style.paddingTop = isExpanded ? "1.5rem" : "0";
}

function dispatchMainClick(event: MouseEvent): void {
  if (!(event.target instanceof Element)) return;
  if (event.target.closest("#admin-auth-modal-overlay")) return;
  const label = event.target.closest("[data-label]")?.getAttribute("data-label");
  if (label === "upload-button") getInput<HTMLInputElement>("upload-file-input").click();
  if (label === "delete-resume-button") deleteResume();
  if (label === "modelOptionsToggle") toggleModelOptions();
  if (label === "submit-button") void submitResume();
  if (label === "update-models") void requestModelUpdate();
  if (label === "editing-preset") selectEditingPreset(event.target.closest<HTMLElement>("[data-label]"));
}

// A preset writes its minutes into the box; Custom empties the box and shows it for typing
function selectEditingPreset(chosen: HTMLElement | null): void {
  if (!chosen) return;
  const minutes = chosen.dataset.minutes ?? "auto";
  const isCustom = minutes === "custom";
  for (const button of document.querySelectorAll<HTMLElement>("#editing-presets .preset-button")) {
    const isActive = button === chosen;
    button.classList.toggle("active", isActive);
    button.setAttribute("aria-pressed", String(isActive));
  }
  getInput<HTMLElement>("editing-minutes-custom").classList.toggle("hidden", !isCustom);
  const input = getInput<HTMLInputElement>("editing-minutes-input");
  input.value = isCustom ? "" : minutes;
  if (isCustom) input.focus();
}

function dispatchMainChange(event: Event): void {
  if (!(event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement)) return;
  const { id, value } = event.target;
  if (id === "ai-type-select") refreshProviderModels(value as Provider, "model-select");
  if (id === "screener-ai-type-select") refreshProviderModels(value as Provider, "screener-model-select");
  if (!(event.target instanceof HTMLInputElement)) return;
  if (id === "editing-time-checkbox") showEditingTimeInput(event.target.checked);
  if (id !== "upload-file-input") return;
  const file = event.target.files?.[0];
  if (file) void readSelectedResume(file);
}

function showEditingTimeInput(isShown: boolean): void {
  getInput<HTMLElement>("editing-minutes-entry").classList.toggle("invisible", !isShown);
}

function showUploadedResume(fileName: string): void {
  const button = getInput<HTMLButtonElement>("upload-button");
  const status = getInput<HTMLElement>("upload-status");
  button.textContent = "Change Resume";
  button.dataset.uploadedFile = fileName;
  status.textContent = `✓ ${fileName}`;
  status.title = fileName;
  status.style.color = "green";
  status.style.display = "inline-block";
  getInput<HTMLElement>("delete-resume-button").style.display = "inline-block";
  getInput<HTMLElement>("upload-list-item").classList.remove("hidden");
}

function resetUploadRow(): void {
  const button = getInput<HTMLButtonElement>("upload-button");
  const status = getInput<HTMLElement>("upload-status");
  button.textContent = "Upload Your Garbage Resume";
  delete button.dataset.uploadedFile;
  status.textContent = "";
  status.title = "";
  status.style.display = "none";
  getInput<HTMLElement>("delete-resume-button").style.display = "none";
  getInput<HTMLInputElement>("upload-file-input").value = "";
}

function showUploadError(error: unknown): void {
  const status = getInput<HTMLElement>("upload-status");
  status.textContent = `✗ ${error instanceof Error ? error.message : String(error)}`;
  status.style.color = "red";
  status.style.display = "inline";
}

function getInput<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) throw new Error(`Cannot update main UI: ${id} is missing`);
  return element as T;
}
