import { EYE_CLOSED_SVG, EYE_OPEN_SVG } from "./form.ts";

export const ADMIN_MODAL_TITLE = "⚠️ Authorization Required to Update Models ⚠️";
interface DialogButton { label: string; value: boolean; className: string }
interface DialogOptions { title: string; lines?: string[]; buttons: DialogButton[] }
interface AdminActions { authorize: () => Promise<void>; cancel: () => void }

export function unhideAdminAuthModal(actions: AdminActions): void {
  let modal = document.getElementById("admin-auth-modal-overlay");
  if (!modal) {
    modal = buildAdminAuthModal(actions);
    (document.getElementById("display-element") ?? document.body).append(modal);
  }
  modal.classList.add("active");
  modal.querySelector<HTMLInputElement>("input")?.focus();
}

export function hideAdminAuthModal(): void {
  const modal = document.getElementById("admin-auth-modal-overlay");
  modal?.classList.remove("active");
  const input = modal?.querySelector<HTMLInputElement>("input");
  if (input) input.value = "";
}

export function displayConfirmModal(title: string, message: string, confirmLabel = "OK", cancelLabel = "CANCEL"): Promise<boolean> {
  return displayDialog({ title, lines: [message], buttons: [
    { label: cancelLabel, value: false, className: "btn-submit btn-cancel" },
    { label: confirmLabel, value: true, className: "btn-submit" },
  ] });
}

export function displayMessageModal(title: string, lines: string[]): Promise<boolean> {
  return displayDialog({ title, lines, buttons: [{ label: "OK", value: true, className: "btn-submit" }] });
}

export function displayDialog(options: DialogOptions): Promise<boolean> {
  return new Promise((resolve) => {
    const overlay = createElement("div", "modal-overlay active", "dialog-modal-overlay");
    const content = createElement("div", "modal-content");
    const title = createElement("h2", "modal-title modal-title-neutral");
    title.textContent = options.title;
    content.append(title, buildDialogBody(options.lines ?? []), buildDialogButtons(options.buttons, overlay, resolve));
    overlay.append(content);
    document.body.append(overlay);
  });
}

function buildAdminAuthModal(actions: AdminActions): HTMLDivElement {
  const overlay = createElement("div", "modal-overlay", "admin-auth-modal-overlay");
  const content = createElement("div", "modal-content");
  const title = createElement("h2", "modal-title");
  title.textContent = ADMIN_MODAL_TITLE;
  content.append(title, buildPasswordRow(actions.authorize), buildAdminButtons(actions));
  overlay.append(content);
  return overlay;
}

function buildPasswordRow(authorize: () => Promise<void>): HTMLDivElement {
  const wrapper = createElement("div", "password-input-wrapper");
  const input = createElement("input", "password-input", "admin-auth-modal-input");
  input.type = "password";
  input.placeholder = "Enter admin password";
  input.addEventListener("keydown", (event) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    event.stopPropagation();
    void authorize();
  });
  const toggle = createElement("button", "password-toggle-btn");
  toggle.type = "button";
  toggle.dataset.label = "pwToggle";
  toggle.innerHTML = EYE_CLOSED_SVG;
  toggle.addEventListener("click", (event) => {
    event.stopPropagation();
    togglePassword(input, toggle);
  });
  wrapper.append(input, toggle);
  return wrapper;
}

function buildAdminButtons(actions: AdminActions): HTMLDivElement {
  const wrapper = createElement("div", "modal-button-wrapper");
  const cancel = buildAdminButton("cancel", "CANCEL", "btn-cancel");
  cancel.addEventListener("click", () => actions.cancel());
  const submit = buildAdminButton("submit", "AUTHORIZE", "btn-submit");
  submit.addEventListener("click", () => { void actions.authorize(); });
  wrapper.append(cancel, submit);
  return wrapper;
}

function buildAdminButton(action: string, text: string, className: string): HTMLButtonElement {
  const button = createElement("button", className, `admin-auth-modal-${action}`);
  button.type = "button";
  button.textContent = text;
  button.dataset.label = `admin-auth-modal-${action}`;
  return button;
}

function buildDialogBody(lines: string[]): HTMLDivElement {
  const body = createElement("div", "modal-body");
  for (const text of lines) {
    const line = createElement("p", "modal-line");
    line.textContent = text;
    body.append(line);
  }
  return body;
}

function buildDialogButtons(buttons: DialogButton[], overlay: HTMLElement, resolve: (value: boolean) => void): HTMLDivElement {
  const wrapper = createElement("div", "modal-button-wrapper");
  for (const entry of buttons) {
    const button = createElement("button", entry.className);
    button.type = "button";
    button.textContent = entry.label;
    button.addEventListener("click", () => { overlay.remove(); resolve(entry.value); });
    wrapper.append(button);
  }
  return wrapper;
}

function togglePassword(input: HTMLInputElement, button: HTMLButtonElement): void {
  const isHidden = input.type === "password";
  input.type = isHidden ? "text" : "password";
  button.innerHTML = isHidden ? EYE_OPEN_SVG : EYE_CLOSED_SVG;
}

function createElement<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, id?: string): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  element.className = className;
  if (id) element.id = id;
  return element;
}
