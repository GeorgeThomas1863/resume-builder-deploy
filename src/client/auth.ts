import "./styles.css";
import "./media-styles.css";
import { buildAuthForm, EYE_CLOSED_SVG, EYE_OPEN_SVG } from "./form.ts";

export function initializeAuthPage(): void {
  const auth = document.getElementById("auth-element");
  if (!auth) throw new Error("Cannot initialize auth page: auth-element is missing");
  auth.append(buildAuthForm());
  auth.addEventListener("click", dispatchAuthClick);
  auth.addEventListener("keydown", dispatchAuthKey);
}

let isAuthorizing = false;

export async function submitSiteAuthorization(): Promise<void> {
  const input = document.getElementById("auth-pw-input") as HTMLInputElement;
  if (!input.value || isAuthorizing) return;
  isAuthorizing = true;
  try {
    await sendSiteAuthorization(input.value);
  } catch (error) {
    console.error("Site authorization failed", error);
    showAuthError("Could not reach the server");
  } finally {
    isAuthorizing = false;
  }
}

async function sendSiteAuthorization(password: string): Promise<void> {
  const response = await fetch("/site-auth-route", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ route: "/site-auth-route", pw: password }),
  });
  if (response.status === 429) {
    showAuthError("Too many attempts. Try again in 15 minutes.");
    return;
  }
  if (!response.ok) {
    showAuthError(`Server error (${response.status})`);
    return;
  }
  const data = await response.json();
  if (data.redirect) window.location.href = data.redirect;
}

function dispatchAuthClick(event: MouseEvent): void {
  if (!(event.target instanceof Element)) return;
  const label = event.target.closest("[data-label]")?.getAttribute("data-label");
  if (label === "auth-submit") void submitSiteAuthorization();
  if (label === "pwToggle") toggleSitePassword();
}

function dispatchAuthKey(event: KeyboardEvent): void {
  if (event.key !== "Enter" || !(event.target instanceof Element)) return;
  if (event.target.id !== "auth-pw-input") return;
  event.preventDefault();
  void submitSiteAuthorization();
}

function toggleSitePassword(): void {
  const input = document.getElementById("auth-pw-input") as HTMLInputElement;
  const button = document.getElementById("toggle-auth-pw-button") as HTMLButtonElement;
  const isHidden = input.type === "password";
  input.type = isHidden ? "text" : "password";
  button.innerHTML = isHidden ? EYE_OPEN_SVG : EYE_CLOSED_SVG;
}

function showAuthError(message: string): void {
  let error = document.getElementById("auth-error");
  if (!error) {
    error = document.createElement("li");
    error.id = "auth-error";
    error.style.color = "red";
    document.getElementById("auth-form-wrapper")?.append(error);
  }
  error.textContent = message;
}

if (document.getElementById("auth-element")) initializeAuthPage();
