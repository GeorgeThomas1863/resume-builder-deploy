import { PROVIDERS, type ModelOption } from "../shared/models.ts";
import { refreshModelSelects } from "./model-select.ts";

export const EYE_CLOSED_SVG = `<svg id="eye-closed-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" data-label="pwToggle"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/><path d="M2 2l20 20"/></svg>`;
export const EYE_OPEN_SVG = `<svg id="eye-open-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" data-label="pwToggle"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>`;
const EXPAND_OPTIONS_SVG = `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" data-label="modelOptionsToggle"><line x1="12" y1="5" x2="12" y2="19"></line><line class="horizontal-line" x1="5" y1="12" x2="19" y2="12"></line></svg>`;

export function buildInputForm(): HTMLElement {
  const wrapper = createElement("div", "input-form-wrapper");
  const content = createElement("div", "input-form-element", "form-element collapse-content");
  content.append(buildUploadRow(), buildOptionsRow(), buildJobRow(), buildSubmitRow());
  wrapper.append(buildCollapseCard(content));
  return wrapper;
}

export function buildAuthForm(): HTMLElement {
  const wrapper = createElement("ul", "auth-form-wrapper");
  const passwordRow = createElement("li", "auth-pw-list-item");
  const label = buildLabel("auth-pw-input", "Welcome to the Resume Builder");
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
  const actions = createElement("div", "upload-actions");
  actions.append(buildButton("upload-button", "btn-upload", "Upload Your Garbage Resume", "upload-button"), buildOptionsToggle());
  row.append(input, actions, controls);
  return row;
}

function buildOptionsToggle(): HTMLElement {
  const field = createElement("div", "model-options-toggle");
  const wrapper = createElement("div", "", "toggle-wrapper");
  wrapper.dataset.label = "modelOptionsToggle";
  wrapper.title = "Options";
  const button = buildButton("toggle-button", "model-options-toggle-btn", "", "modelOptionsToggle");
  button.innerHTML = EXPAND_OPTIONS_SVG;
  button.setAttribute("aria-expanded", "false");
  button.setAttribute("aria-label", "Options");
  wrapper.append(button);
  field.append(wrapper);
  return field;
}

function buildOptionsRow(): HTMLElement {
  const row = createElement("li", "model-options-list-item", "form-list-item hidden");
  row.append(buildDocumentGroup(), buildModelsGroup());
  return row;
}

function buildDocumentGroup(): HTMLElement {
  const group = buildOptionsGroup("document-options", "Document Output");
  group.append(buildSwitchLine("verbose-checkbox-div", "verbose-checkbox", "Verbose Resume (2+ Pages)"));
  group.append(buildSwitchLine("author-name-line", "author-name-checkbox", "Inject a Document Author Name?"));
  group.append(buildSwitchLine("editing-time-line", "editing-time-checkbox", "Inject a Document Editing Time?"), buildEditingMinutesEntry());
  return group;
}

function buildModelsGroup(): HTMLElement {
  const group = buildOptionsGroup("models-options", "Models");
  group.append(buildModelPair(false), buildModelPair(true), buildButton("update-models-button", "btn-update-models", "Update Models", "update-models"));
  return group;
}

function buildModelPair(isScreener: boolean): HTMLElement {
  const pair = createElement("div", isScreener ? "screener-select-row" : "builder-select-row", "model-pair");
  const providerId = isScreener ? "screener-ai-type-select" : "ai-type-select";
  const modelId = isScreener ? "screener-model-select" : "model-select";
  pair.append(buildSelectField(isScreener ? "select-screener-ai-div" : "select-ai-div", providerId, isScreener ? "Screener AI" : "First Draft AI", PROVIDERS));
  pair.append(buildSelectField(isScreener ? "select-screener-model-div" : "select-model-div", modelId, isScreener ? "Screener Model" : "Select Model", []));
  return pair;
}

function buildOptionsGroup(id: string, title: string): HTMLElement {
  const group = createElement("div", id, "options-group");
  const heading = createElement("div", "", "options-heading");
  heading.textContent = title;
  group.append(heading);
  return group;
}

function buildSwitchLine(lineId: string, checkboxId: string, text: string): HTMLElement {
  const line = createElement("div", lineId, "option-line");
  const checkbox = createElement("input", checkboxId, "switch");
  checkbox.type = "checkbox";
  checkbox.checked = true;
  checkbox.setAttribute("role", "switch");
  line.append(checkbox, buildLabel(checkboxId, text));
  return line;
}

// Preset buttons fill in the minutes box; the box itself shows only for Custom
const EDITING_PRESETS = [
  { minutes: "auto", text: "Random" },
  { minutes: "30", text: "30m" },
  { minutes: "60", text: "60m" },
  { minutes: "custom", text: "Custom…" },
];

function buildEditingMinutesEntry(): HTMLElement {
  const entry = createElement("div", "editing-minutes-entry", "option-entry");
  const presets = createElement("div", "editing-presets", "preset-group");
  presets.setAttribute("role", "group");
  presets.setAttribute("aria-label", "Document editing time");
  for (const preset of EDITING_PRESETS) {
    const button = buildButton("", "preset-button", preset.text, "editing-preset");
    button.dataset.minutes = preset.minutes;
    const isActive = preset.minutes === "auto";
    button.classList.toggle("active", isActive);
    button.setAttribute("aria-pressed", String(isActive));
    presets.append(button);
  }
  entry.append(presets, buildCustomMinutes());
  return entry;
}

function buildCustomMinutes(): HTMLElement {
  const custom = createElement("div", "editing-minutes-custom", "option-custom hidden");
  const input = createElement("input", "editing-minutes-input", "form-input");
  input.type = "text";
  input.inputMode = "numeric";
  input.placeholder = "minutes";
  input.value = "auto";
  input.setAttribute("aria-label", "Document editing time in minutes");
  const unit = createElement("span", "", "option-unit");
  unit.textContent = "min";
  custom.append(input, unit);
  return custom;
}

function buildJobRow(): HTMLElement {
  const row = createElement("li", "paste-job-list-item", "form-list-item");
  const textarea = createElement("textarea", "paste-job-input", "form-textarea");
  textarea.rows = 20;
  textarea.name = textarea.id;
  textarea.placeholder = "[Paste the ENTIRE description of a job you want to apply to here]";
  row.append(buildLabel(textarea.id, "Job Description"), textarea);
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
