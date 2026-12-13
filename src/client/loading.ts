const RESULT_AUTO_DISMISS_MS = 15000;
let resultDismissTimer: ReturnType<typeof setTimeout> | undefined;

export function displayLoading(headline: string): void {
  const overlay = getLoadingOverlay();
  clearTimeout(resultDismissTimer);
  overlay.querySelector(".loading-text")!.textContent = headline;
  overlay.querySelector("#loading-steps")!.replaceChildren();
  overlay.classList.remove("result-mode");
  overlay.classList.add("active");
}

export function displayLoadingStep(message: string): void {
  const step = document.createElement("div");
  step.className = "loading-step";
  step.textContent = message;
  appendLoadingStep(step);
}

export function displayLoadingAudit(audit: string): void {
  const block = document.createElement("div");
  block.className = "loading-audit";
  const title = document.createElement("div");
  title.className = "loading-audit-title";
  title.textContent = "What the checking pass found and fixed:";
  const body = document.createElement("div");
  body.className = "loading-audit-body";
  body.textContent = audit;
  block.append(title, body);
  appendLoadingStep(block);
}

// A success message closes itself, unless the checking pass's findings are on screen to be read.
export function displayResult(message: string, success: boolean): void {
  const overlay = getLoadingOverlay();
  const result = overlay.querySelector<HTMLElement>("#run-result-message")!;
  result.textContent = message;
  result.className = `run-result-message ${success ? "success" : "error"}`;
  overlay.classList.add("result-mode", "active");
  clearTimeout(resultDismissTimer);
  const hasAudit = overlay.querySelector(".loading-audit") !== null;
  if (success && !hasAudit) resultDismissTimer = setTimeout(removeLoading, RESULT_AUTO_DISMISS_MS);
}

// No run started, so the last run's steps and findings must not show beside this error.
export function displayStartError(message: string): void {
  getLoadingOverlay().querySelector("#loading-steps")!.replaceChildren();
  displayResult(message, false);
}

export function removeLoading(): void {
  clearTimeout(resultDismissTimer);
  document.getElementById("loading-overlay")?.classList.remove("active", "result-mode");
}

function appendLoadingStep(element: HTMLElement): void {
  const steps = getLoadingOverlay().querySelector<HTMLElement>("#loading-steps")!;
  steps.append(element);
  steps.scrollTop = steps.scrollHeight;
}

function getLoadingOverlay(): HTMLElement {
  const existing = document.getElementById("loading-overlay");
  if (existing) return existing;
  const overlay = buildLoadingOverlay();
  document.body.append(overlay);
  return overlay;
}

function buildLoadingOverlay(): HTMLDivElement {
  const overlay = document.createElement("div");
  overlay.id = "loading-overlay";
  overlay.className = "loading-overlay";
  const spinner = document.createElement("div");
  spinner.className = "spinner";
  const text = document.createElement("div");
  text.className = "loading-text";
  const steps = document.createElement("div");
  steps.id = "loading-steps";
  steps.className = "loading-steps";
  overlay.append(spinner, text, steps, buildResultPanel());
  return overlay;
}

function buildResultPanel(): HTMLDivElement {
  const panel = document.createElement("div");
  panel.className = "run-result-panel";
  const message = document.createElement("div");
  message.id = "run-result-message";
  message.className = "run-result-message";
  const button = document.createElement("button");
  button.type = "button";
  button.className = "run-result-ok-btn";
  button.textContent = "OK";
  button.addEventListener("click", removeLoading);
  panel.append(message, button);
  return panel;
}
