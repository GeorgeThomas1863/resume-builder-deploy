import { requestJson } from "./api.ts";
import { applyModelLineup } from "./model-select.ts";
import { displayConfirmModal, displayMessageModal, hideAdminAuthModal, unhideAdminAuthModal } from "./modal.ts";
import { displayLoading, displayLoadingStep, removeLoading } from "./loading.ts";
import { readEventStream } from "./event-stream.ts";
import { MODEL_LINES, MODEL_PROVIDER_LABELS } from "../shared/models.ts";
import type { LineupChange, ModelLineup, ModelProvider, UpdateModelsEvent } from "../shared/models.ts";

const CONFIRM_MESSAGE = "Check OpenAI and Anthropic for their newest models and switch each model line to its newest version that this app can run? Models that fail the compatibility check stay as they are.";
const LOADING_HEADLINE = "Checking OpenAI and Anthropic for newer models…";
const PROVIDER_ORDER = Object.keys(MODEL_LINES) as ModelProvider[];
interface ProviderError { provider: string; message: string }
interface UpdateResult {
  success?: boolean;
  message?: string;
  status?: number;
  data?: { lineup?: unknown; changes?: LineupChange[]; skipped?: { id: string; reason: string }[]; errors?: ProviderError[]; updatedAt?: string };
}
let isRunning = false;
let isCheckingAdmin = false;
let hasPendingUpdate = false;
let isAuthorizing = false;

export async function requestModelUpdate(): Promise<void> {
  if (isRunning || isCheckingAdmin) return;
  isCheckingAdmin = true;
  try {
    const response = await requestJson<{ isAdmin?: boolean }>("/check-admin-auth");
    if (!response.ok || !response.data.isAdmin) return requestAdminForUpdate();
  } catch (error) {
    console.warn("Could not check admin authorization", error);
    return requestAdminForUpdate();
  } finally {
    isCheckingAdmin = false;
  }
  await executeUpdateModels();
}

export async function submitAdminAuthorization(): Promise<void> {
  const input = document.getElementById("admin-auth-modal-input") as HTMLInputElement | null;
  if (!input?.value || isAuthorizing) return;
  isAuthorizing = true;
  try {
    const response = await requestJson<{ success?: boolean; message?: string; error?: string }>("/admin-auth-submit", "POST", { route: "/admin-auth-submit", pw: input.value });
    if (!response.ok) { alert(response.data.message ?? response.data.error ?? `Server error (${response.status})`); return; }
    if (!response.data.success) { alert("Invalid admin password"); return; }
    hideAdminAuthModal();
    const shouldResume = hasPendingUpdate;
    hasPendingUpdate = false;
    if (shouldResume) await executeUpdateModels();
  } catch (error) {
    console.warn("Admin authorization failed", error);
    alert(error instanceof Error ? error.message : "Admin authorization failed");
  } finally {
    isAuthorizing = false;
  }
}

export function cancelAdminAuthorization(): void {
  hideAdminAuthModal();
  hasPendingUpdate = false;
}

export async function executeUpdateModels(): Promise<void> {
  if (isRunning) return;
  isRunning = true;
  const button = document.querySelector<HTMLButtonElement>('[data-label="update-models"]');
  try {
    const confirmed = await displayConfirmModal("Update Models", CONFIRM_MESSAGE, "Update Models", "Cancel");
    if (!confirmed) return;
    setButtonLoading(button, true);
    displayLoading(LOADING_HEADLINE);
    const result = await postUpdateModels();
    removeLoading();
    setButtonLoading(button, false);
    if (result.status === 403) return requestAdminForUpdate();
    await displayUpdateResult(result);
  } finally {
    setButtonLoading(button, false);
    isRunning = false;
  }
}

function requestAdminForUpdate(): void {
  hasPendingUpdate = true;
  unhideAdminAuthModal({ authorize: submitAdminAuthorization, cancel: cancelAdminAuthorization });
}

function setButtonLoading(button: HTMLButtonElement | null, isLoading: boolean): void {
  if (!button) return;
  if (isLoading && !button.disabled) button.dataset.idleText = button.textContent ?? "Update Models";
  button.disabled = isLoading;
  button.classList.toggle("loading", isLoading);
  button.textContent = isLoading ? "Updating..." : (button.dataset.idleText ?? button.textContent);
}

async function postUpdateModels(): Promise<UpdateResult> {
  let response: Response;
  try {
    response = await fetch("/update-models", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ route: "/update-models" }) });
  } catch {
    return { success: false, message: "Could not reach the server" };
  }
  if (!response.ok) return readUpdateRefusal(response);
  try {
    return await readEventStream<UpdateModelsEvent, UpdateResult>(response, "Update Models failed", showUpdateProgress);
  } catch (error) {
    return { success: false, message: error instanceof Error ? error.message : String(error) };
  }
}

// Requests turned away before the update starts (such as a missing admin login) get a plain JSON reply.
async function readUpdateRefusal(response: Response): Promise<UpdateResult> {
  try {
    return { ...await response.json() as UpdateResult, status: response.status };
  } catch {
    return { success: false, message: `Server error (${response.status})`, status: response.status };
  }
}

function showUpdateProgress(event: UpdateModelsEvent): UpdateResult | undefined {
  if (event.type === "done") return event.result;
  displayLoadingStep(event.message);
  return undefined;
}

async function displayUpdateResult(result: UpdateResult): Promise<void> {
  if (!result.success) {
    await displayMessageModal("Update Models failed", [result.message || "Failed to update models.", ...buildErrorLines(result.data?.errors)]);
    return;
  }
  applyModelLineup(result.data?.lineup);
  await displayMessageModal("Models updated", buildResultLines(result));
}

function buildResultLines(result: UpdateResult): string[] {
  const lines = [result.message || "Models updated."];
  lines.push(...buildLineupLines(result.data));
  for (const item of result.data?.skipped ?? []) lines.push(`Not switched: ${item.id} (${item.reason})`);
  lines.push(...buildErrorLines(result.data?.errors));
  if (result.data?.updatedAt) lines.push(`Saved at ${new Date(result.data.updatedAt).toLocaleString()}`);
  return lines;
}

function buildLineupLines(data: UpdateResult["data"]): string[] {
  const lineup = data?.lineup as ModelLineup | undefined;
  if (!lineup) return [];
  const lines: string[] = [];
  for (const provider of PROVIDER_ORDER) {
    for (const line of MODEL_LINES[provider]) {
      const id = (lineup[provider] as Record<string, string | undefined> | undefined)?.[line] ?? "(none)";
      const change = findChange(data?.changes, provider, line);
      const status = change ? `switched from ${change.from ?? "(none)"}` : "no change";
      lines.push(`${MODEL_PROVIDER_LABELS[provider]} ${line}: ${id} (${status})`);
    }
  }
  return lines;
}

function findChange(changes: LineupChange[] = [], provider: ModelProvider, line: string): LineupChange | undefined {
  for (const change of changes) {
    if (change.provider === provider && change.line === line) return change;
  }
  return undefined;
}

function buildErrorLines(errors: ProviderError[] = []): string[] {
  const lines: string[] = [];
  for (const error of errors) lines.push(`Provider error - ${error.provider}: ${error.message}`);
  return lines;
}
