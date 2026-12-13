export type LoadingOptions = { subtitle?: string; stages?: string[] };
type RowState = "pending" | "active" | "done" | "failed";

const SUCCESS_TITLE = "Your new resume is ready (you're welcome)";
const ERROR_TITLE = "Something went wrong";
let elapsedTimer: ReturnType<typeof setInterval> | undefined;
let hasStages = false;
let activeRowIndex = -1;
let downloadAgain: (() => void) | undefined;

export function displayLoading(headline: string, options: LoadingOptions = {}): void {
  const overlay = getLoadingOverlay();
  overlay.querySelector(".loading-text")!.textContent = headline;
  overlay.querySelector(".loading-subtitle")!.textContent = options.subtitle ?? "";
  clearRunDetails(overlay);
  buildStageRows(overlay, options.stages ?? []);
  startElapsedTimer(overlay);
  overlay.classList.remove("result-mode");
  overlay.classList.add("active");
}

// With named stages, each progress message moves the checklist one stage on; without them, each message is its own row.
export function displayLoadingStep(message: string): void {
  if (hasStages) advanceStage(message);
  else appendMessageRow(message);
}

// The result stays until the user clicks Done. Browsers do not report a cancelled download, so a finished file always gets a "Download again" button.
export function displayResult(message: string, success: boolean, onDownloadAgain?: () => void): void {
  const overlay = getLoadingOverlay();
  downloadAgain = onDownloadAgain;
  overlay.querySelector<HTMLButtonElement>(".run-result-download-btn")!.hidden = !onDownloadAgain;
  stopElapsedTimer(overlay);
  finishRows(overlay, success);
  overlay.querySelector(".loading-text")!.textContent = success ? SUCCESS_TITLE : ERROR_TITLE;
  const result = overlay.querySelector<HTMLElement>("#run-result-message")!;
  result.textContent = message;
  result.className = `run-result-message ${success ? "success" : "error"}`;
  overlay.classList.add("result-mode", "active");
}

// No run started, so the last run's steps must not show beside this error.
export function displayStartError(message: string): void {
  clearRunDetails(getLoadingOverlay());
  displayResult(message, false);
}

export function removeLoading(): void {
  clearInterval(elapsedTimer);
  document.getElementById("loading-overlay")?.classList.remove("active", "result-mode");
}

function clearRunDetails(overlay: HTMLElement): void {
  overlay.querySelector("#loading-steps")!.replaceChildren();
  hasStages = false;
  activeRowIndex = -1;
}

function buildStageRows(overlay: HTMLElement, stages: string[]): void {
  const steps = overlay.querySelector("#loading-steps")!;
  for (const stage of stages) steps.append(buildRow(stage));
  hasStages = stages.length > 0;
}

function startElapsedTimer(overlay: HTMLElement): void {
  const timer = overlay.querySelector<HTMLElement>(".loading-timer")!;
  const startedAt = Date.now();
  clearInterval(elapsedTimer);
  timer.textContent = formatElapsed(0);
  elapsedTimer = setInterval(() => {
    timer.textContent = formatElapsed(Date.now() - startedAt);
  }, 1000);
}

function stopElapsedTimer(overlay: HTMLElement): void {
  clearInterval(elapsedTimer);
  overlay.querySelector(".loading-timer")!.textContent = "";
}

// Server messages read "<what just finished>. <what starts now>…", so the first sentence closes the finished stage.
function advanceStage(message: string): void {
  const rows = readRows();
  const nextIndex = Math.min(activeRowIndex + 1, rows.length - 1);
  if (nextIndex === activeRowIndex) {
    setRowDetail(rows[nextIndex]!, message);
    return;
  }
  const { finished, starting } = splitStageMessage(message);
  if (activeRowIndex >= 0) {
    setRowState(rows[activeRowIndex]!, "done");
    setRowDetail(rows[activeRowIndex]!, finished);
  }
  activeRowIndex = nextIndex;
  setRowState(rows[nextIndex]!, "active");
  setRowDetail(rows[nextIndex]!, nextIndex === 0 ? message : starting);
}

function splitStageMessage(message: string): { finished: string; starting: string } {
  const breakIndex = message.indexOf(". ");
  if (breakIndex === -1) return { finished: message, starting: "" };
  return { finished: message.slice(0, breakIndex), starting: message.slice(breakIndex + 2) };
}

function appendMessageRow(message: string): void {
  const rows = readRows();
  const previous = rows[rows.length - 1];
  if (previous) setRowState(previous, "done");
  const row = buildRow("");
  setRowDetail(row, message);
  setRowState(row, "active");
  const overlay = getLoadingOverlay();
  overlay.querySelector("#loading-steps")!.append(row);
  scrollCardToBottom(overlay);
}

// The card, not the step list, is the scrolling box, so a long run of messages would otherwise leave the newest out of view
function scrollCardToBottom(overlay: HTMLElement): void {
  const card = overlay.querySelector<HTMLElement>(".loading-card")!;
  card.scrollTop = card.scrollHeight;
}

// A failed run marks the stage it was on; a successful one ticks every stage and drops the "…in progress" text.
function finishRows(overlay: HTMLElement, success: boolean): void {
  const rows = overlay.querySelectorAll<HTMLElement>(".loading-row");
  for (const row of rows) {
    const wasActive = row.dataset.state === "active";
    if (success) setRowState(row, "done");
    if (success && wasActive) setRowDetail(row, "");
    if (!success && wasActive) setRowState(row, "failed");
  }
}

function readRows(): HTMLElement[] {
  return Array.from(getLoadingOverlay().querySelectorAll<HTMLElement>(".loading-row"));
}

function buildRow(label: string): HTMLDivElement {
  const row = document.createElement("div");
  row.className = "loading-row";
  const icon = document.createElement("div");
  icon.className = "loading-row-icon";
  const text = document.createElement("div");
  text.className = "loading-row-text";
  if (label) {
    const labelElement = document.createElement("div");
    labelElement.className = "loading-row-label";
    labelElement.textContent = label;
    text.append(labelElement);
  }
  const detail = document.createElement("div");
  detail.className = "loading-step";
  text.append(detail);
  row.append(icon, text);
  setRowState(row, "pending");
  return row;
}

function setRowState(row: HTMLElement, state: RowState): void {
  row.dataset.state = state;
  const icon = row.querySelector(".loading-row-icon")!;
  icon.textContent = state === "done" ? "✓" : state === "failed" ? "✕" : "";
}

function setRowDetail(row: HTMLElement, detail: string): void {
  row.querySelector(".loading-step")!.textContent = detail;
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
  const card = document.createElement("div");
  card.className = "loading-card";
  card.setAttribute("role", "status");
  card.setAttribute("aria-live", "polite");
  const subtitle = document.createElement("div");
  subtitle.className = "loading-subtitle";
  const steps = document.createElement("div");
  steps.id = "loading-steps";
  steps.className = "loading-steps";
  card.append(buildCardHeader(), subtitle, steps, buildResultPanel());
  overlay.append(card);
  return overlay;
}

function buildCardHeader(): HTMLDivElement {
  const header = document.createElement("div");
  header.className = "loading-card-header";
  const text = document.createElement("h2");
  text.className = "loading-text";
  const timer = document.createElement("span");
  timer.className = "loading-timer";
  header.append(text, timer);
  return header;
}

function buildResultPanel(): HTMLDivElement {
  const panel = document.createElement("div");
  panel.className = "run-result-panel";
  const message = document.createElement("div");
  message.id = "run-result-message";
  message.className = "run-result-message";
  const actions = document.createElement("div");
  actions.className = "run-result-actions";
  actions.append(buildDownloadAgainButton(), buildDoneButton());
  panel.append(message, actions);
  return panel;
}

function buildDownloadAgainButton(): HTMLButtonElement {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "run-result-download-btn";
  button.textContent = "Download again";
  button.hidden = true;
  button.addEventListener("click", () => downloadAgain?.());
  return button;
}

function buildDoneButton(): HTMLButtonElement {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "run-result-ok-btn";
  button.textContent = "Done";
  button.addEventListener("click", removeLoading);
  return button;
}

function formatElapsed(elapsedMs: number): string {
  const totalSeconds = Math.floor(elapsedMs / 1000);
  const seconds = String(totalSeconds % 60).padStart(2, "0");
  return `${Math.floor(totalSeconds / 60)}:${seconds} elapsed`;
}
