const RESULT_AUTO_DISMISS_MS = 15000;
let resultDismissTimer: ReturnType<typeof setTimeout> | undefined;

export function displayLoading(): void {
  const overlay = getLoadingOverlay();
  clearTimeout(resultDismissTimer);
  overlay.classList.remove("result-mode");
  overlay.classList.add("active");
}

export function displayResult(message: string, success: boolean): void {
  const overlay = getLoadingOverlay();
  const result = overlay.querySelector<HTMLElement>("#run-result-message")!;
  result.textContent = message;
  result.className = `run-result-message ${success ? "success" : "error"}`;
  overlay.classList.add("result-mode", "active");
  clearTimeout(resultDismissTimer);
  if (success) resultDismissTimer = setTimeout(removeLoading, RESULT_AUTO_DISMISS_MS);
}

export function removeLoading(): void {
  clearTimeout(resultDismissTimer);
  document.getElementById("loading-overlay")?.classList.remove("active", "result-mode");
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
  text.textContent = "Processing your garbage, should take 30-60 seconds, inshaAllah";
  overlay.append(spinner, text, buildResultPanel());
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
