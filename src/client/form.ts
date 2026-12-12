import { PROVIDERS, SERVICE_TIERS, MAX_TOKENS_RANGE, TEMPERATURE_RANGE, type ModelOption } from "../shared/models.ts";
import { refreshModelSelects } from "./model-select.ts";

export const EYE_CLOSED_SVG = `<svg id="eye-closed-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" data-label="pwToggle"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/><path d="M2 2l20 20"/></svg>`;
export const EYE_OPEN_SVG = `<svg id="eye-open-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" data-label="pwToggle"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>`;
const EXPAND_OPTIONS_SVG = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" data-label="modelOptionsToggle"><line x1="12" y1="5" x2="12" y2="19"></line><line class="horizontal-line" x1="5" y1="12" x2="19" y2="12"></line></svg>`;

export function buildInputForm(): HTMLElement {
  const wrapper = createElement("div", "input-form-wrapper");
  const content = createElement("div", "input-form-element", "form-element collapse-content");
  content.append(buildUploadRow(), buildModelRow(false), buildModelRow(true), buildOptionsRow(), buildJobRow(), buildEditingRow(), buildSubmitRow());
  wrapper.append(buildCollapseCard(content));
  return wrapper;
}

export function buildAuthForm(): HTMLElement {
  const wrapper = createElement("ul", "auth-form-wrapper");
  const passwordRow = createElement("li", "auth-pw-list-item");
  const label = buildLabel("auth-pw-input", "Welcome to the Resume Prettifier");
  label.id = "auth-label";
  label.className = "";
  const passwordWrapper = createElement("div", "", "password-input-wrapper");
  const input = createElement("input", "auth-pw-input", "password-input");
  input.type = "password";
  input.name = input.id;
  input.placeholder = "Input the site password here";
  const toggle = buildButton("toggle-auth-pw-button", "password-toggle-btn", "", "pwToggle");
  toggle.innerHTML = EYE_CLOSED_SVG;
  passwordWrapper.append(input, toggle);
  passwordRow.append(label, passwordWrapper);
  const buttonRow = createElement("li", "auth-button-list-item");
  buttonRow.append(buildButton("auth-button", "btn-submit", "SUBMIT", "auth-submit"));
  wrapper.append(passwordRow, buttonRow);
  return wrapper;
}

export function initializeModelSelects(): void {
  refreshModelSelects();
}

function buildUploadRow(): HTMLElement {
  const row = createElement("li", "upload-list-item", "form-list-item");
  const input = createElement("input", "upload-file-input");
  input.type = "file";
  input.accept = ".docx,.pdf";
  input.style.display = "none";
  const status = createElement("span", "upload-status", "upload-status");
  status.style.marginLeft = "10px";
  status.style.display = "none";
  const remove = buildButton("delete-resume-button", "btn-delete", "Delete Resume", "delete-resume-button");
  remove.style.display = "none";
  const controls = createElement("div", "", "upload-row-wrapper");
  controls.append(status, remove);
  row.append(input, buildButton("upload-button", "btn-upload", "Upload your default resume", "upload-button"), controls);
  return row;
}

function buildModelRow(isScreener: boolean): HTMLElement {
  const row = createElement("li", isScreener ? "screener-select-row" : "builder-select-row", "form-list-item form-row");
  const providerId = isScreener ? "screener-ai-type-select" : "ai-type-select";
  const modelId = isScreener ? "screener-model-select" : "model-select";
  row.append(buildSelectField(isScreener ? "select-screener-ai-div" : "select-ai-div", providerId, isScreener ? "Screener AI" : "First Pass AI", PROVIDERS));
  row.append(buildSelectField(isScreener ? "select-screener-model-div" : "select-model-div", modelId, isScreener ? "Screener Model" : "Select Model", []));
  row.append(buildOptionsToggle(!isScreener));
  return row;
}

function buildOptionsToggle(isSpacer: boolean): HTMLElement {
  const field = createElement("div", isSpacer ? "toggle-spacer" : "model-options-toggle", "form-select-half");
  if (isSpacer) field.setAttribute("aria-hidden", "true");
  const wrapper = createElement("div", "", "toggle-wrapper");
  if (!isSpacer) wrapper.dataset.label = "modelOptionsToggle";
  const button = buildButton(isSpacer ? "" : "toggle-button", "model-options-toggle-btn", "", "modelOptionsToggle");
  button.innerHTML = EXPAND_OPTIONS_SVG;
  button.setAttribute("aria-expanded", "false");
  button.setAttribute("aria-label", "Toggle model options");
  if (isSpacer) button.tabIndex = -1;
  wrapper.append(button);
  field.append(buildLabel("model-options-select", "Options"), wrapper);
  return field;
}

function buildOptionsRow(): HTMLElement {
  const row = createElement("li", "model-options-list-item", "form-list-item form-row hidden");
  row.append(buildSelectField("priority-div", "priority-select", "Priority", SERVICE_TIERS));
  row.append(buildNumberField("max-tokens-div", "max-tokens-input", "Max Tokens", MAX_TOKENS_RANGE));
  row.append(buildNumberField("temperature-div", "temperature-input", "Temp", TEMPERATURE_RANGE));
  row.append(buildVerboseField());
  const update = createElement("div", "update-models-div");
  update.append(buildButton("update-models-button", "btn-update-models", "Update Models", "update-models"));
  row.append(update);
  return row;
}

function buildVerboseField(): HTMLElement {
  const field = createElement("div", "verbose-checkbox-div", "form-select-half checkbox-wrapper");
  const container = createElement("div", "", "checkbox-container");
  const checkbox = createElement("input", "verbose-checkbox", "form-checkbox");
  checkbox.type = "checkbox";
  checkbox.checked = true;
  checkbox.dataset.label = "verbose-checkbox";
  container.append(checkbox);
  field.append(buildLabel(checkbox.id, "Verbose Resume (2-Page)"), container);
  return field;
}

function buildJobRow(): HTMLElement {
  const row = createElement("li", "paste-job-list-item", "form-list-item");
  const textarea = createElement("textarea", "paste-job-input", "form-textarea");
  textarea.rows = 7;
  textarea.name = textarea.id;
  textarea.placeholder = "[Paste the ENTIRE job description here]";
  row.append(buildLabel(textarea.id, "Job Description"), textarea);
  return row;
}

function buildEditingRow(): HTMLElement {
  const row = createElement("li", "save-options-list-item", "form-list-item");
  const field = createElement("div", "editing-minutes-row");
  const input = createElement("input", "editing-minutes-input", "form-input");
  input.type = "text";
  input.placeholder = "auto";
  input.value = "auto";
  field.append(buildLabel(input.id, "Editing Time (min)"), input);
  row.append(field);
  return row;
}

function buildSubmitRow(): HTMLElement {
  const row = createElement("li", "submit-list-item", "form-list-item");
  row.append(buildButton("form-submit-button", "btn-submit", "SUBMIT", "submit-button"));
  return row;
}

function buildCollapseCard(content: HTMLElement): HTMLElement {
  const container = createElement("div", "", "collapse-container ");
  const header = createElement("div", "", "collapse-header");
  const arrow = createElement("div", "collapse-arrow", "collapse-arrow expanded");
  const title = createElement("h2", "", "form-title collapse-title");
  title.textContent = "Tool to Prettify Your Resume ";
  const subtitle = createElement("span", "", "title-subtitle");
  subtitle.textContent = '("align it with a job description")';
  title.append(subtitle);
  header.append(arrow, title);
  header.addEventListener("click", () => toggleCard(arrow, content));
  container.append(header, content);
  return container;
}

function toggleCard(arrow: HTMLElement, content: HTMLElement): void {
  arrow.classList.toggle("expanded");
  content.classList.toggle("hidden");
}

function buildSelectField(id: string, selectId: string, text: string, options: readonly ModelOption[]): HTMLElement {
  const field = createElement("div", id, "form-select-half");
  const select = createElement("select", selectId, "form-select");
  select.dataset.label = selectId;
  for (const item of options) {
    const option = createElement("option");
    option.value = item.value;
    option.textContent = item.text;
    select.append(option);
  }
  field.append(buildLabel(selectId, text), select);
  return field;
}

function buildNumberField(id: string, inputId: string, text: string, range: { min: number; max: number; step: number; default: number }): HTMLElement {
  const field = createElement("div", id, "form-select-half");
  const input = createElement("input", inputId, "form-input");
  input.type = "number";
  input.min = String(range.min);
  input.max = String(range.max);
  input.step = String(range.step);
  input.value = String(range.default);
  input.placeholder = input.value;
  field.append(buildLabel(inputId, text), input);
  return field;
}

function buildButton(id: string, className: string, text: string, label: string): HTMLButtonElement {
  const button = createElement("button", id, className);
  button.type = "button";
  button.textContent = text;
  button.dataset.label = label;
  return button;
}

function buildLabel(id: string, text: string): HTMLLabelElement {
  const label = createElement("label", "", "form-label");
  label.htmlFor = id;
  label.textContent = text;
  return label;
}

function createElement<K extends keyof HTMLElementTagNameMap>(tag: K, id = "", className = ""): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  if (id) element.id = id;
  if (className) element.className = className;
  return element;
}
