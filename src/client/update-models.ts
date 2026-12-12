import { requestJson } from "./api.ts";
import { applyModelLineup } from "./model-select.ts";
import { displayConfirmModal, displayMessageModal, hideAdminAuthModal, unhideAdminAuthModal } from "./modal.ts";

const CONFIRM_MESSAGE = "Check OpenAI and Anthropic for their newest models and switch each model line to its newest version that this app can run? Models that fail the compatibility check stay as they are.";
interface ProviderError { provider: string; message: string }
interface UpdateResult {
  success?: boolean;
  message?: string;
  status?: number;
  data?: { lineup?: unknown; skipped?: { id: string; reason: string }[]; errors?: ProviderError[] };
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
    const result = await postUpdateModels();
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
  try {
    const response = await requestJson<UpdateResult>("/update-models", "POST", { route: "/update-models" });
    return { ...response.data, status: response.status };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not reach the server";
    return { success: false, message: message.startsWith("Could not reach") ? "Could not reach the server" : message };
  }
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
  for (const item of result.data?.skipped ?? []) lines.push(`Not switched: ${item.id} (${item.reason})`);
  lines.push(...buildErrorLines(result.data?.errors));
  return lines;
}

function buildErrorLines(errors: ProviderError[] = []): string[] {
  const lines: string[] = [];
  for (const error of errors) lines.push(`Provider error - ${error.provider}: ${error.message}`);
  return lines;
}
