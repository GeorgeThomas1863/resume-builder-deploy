import { beforeEach, describe, expect, it, vi } from "vitest";
import { buildAuthForm, buildInputForm, initializeModelSelects } from "../../src/client/form.ts";
import { bindMainEvents, deleteResume, readSelectedResume, restoreResumeUpload } from "../../src/client/events.ts";
import { readResumeFile, loadStoredResume, saveStoredResume, clearStoredResume } from "../../src/client/resume-input.ts";
import { initializeAuthPage, submitSiteAuthorization } from "../../src/client/auth.ts";

vi.mock("../../src/client/resume-input.ts", () => ({
  readResumeFile: vi.fn(), loadStoredResume: vi.fn(), saveStoredResume: vi.fn(), clearStoredResume: vi.fn(),
}));
vi.mock("../../src/client/submit.ts", () => ({ submitResume: vi.fn() }));
vi.mock("../../src/client/update-models.ts", () => ({ requestModelUpdate: vi.fn() }));

beforeEach(() => {
  vi.clearAllMocks();
  document.body.replaceChildren();
  const display = document.createElement("div");
  display.id = "display-element";
  document.body.append(display);
  display.append(buildInputForm());
  initializeModelSelects();
  bindMainEvents();
});

describe("ported form", () => {
  it("offers shared model defaults and removes private/local server controls", () => {
    expect(input<HTMLSelectElement>("model-select").value).toBe("gpt-6.1-terra");
    expect(input<HTMLSelectElement>("screener-model-select").value).toBe("gpt-6.2-sol");
    expect(document.getElementById("prebuilt-checkbox")).toBeNull();
    expect(document.getElementById("pi-checkbox")).toBeNull();
    expect(document.getElementById("save-dir-input")).toBeNull();
    expect(input<HTMLInputElement>("verbose-checkbox").checked).toBe(true);
  });

  it("starts with an empty site password", () => {
    document.body.append(buildAuthForm());
    expect(input<HTMLInputElement>("auth-pw-input").value).toBe("");
    expect(input<HTMLInputElement>("auth-pw-input").type).toBe("password");
  });

  it("displays rate limiting on the auth card", async () => {
    const auth = document.createElement("div");
    auth.id = "auth-element";
    document.body.append(auth);
    initializeAuthPage();
    input<HTMLInputElement>("auth-pw-input").value = "test password";
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ status: 429 }));
    await submitSiteAuthorization();
    expect(input("auth-error").textContent).toBe("Too many attempts. Try again in 15 minutes.");
    vi.unstubAllGlobals();
  });

  it("submits Enter from the site password input", async () => {
    const auth = document.createElement("div");
    auth.id = "auth-element";
    document.body.append(auth);
    initializeAuthPage();
    input<HTMLInputElement>("auth-pw-input").value = "test password";
    const fetchSpy = vi.fn().mockResolvedValue({ status: 429 });
    vi.stubGlobal("fetch", fetchSpy);
    const event = new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true });
    input("auth-pw-input").dispatchEvent(event);
    await vi.waitFor(() => expect(fetchSpy).toHaveBeenCalledOnce());
    expect(event.defaultPrevented).toBe(true);
    vi.unstubAllGlobals();
  });

  it("allows Enter in the job textarea", () => {
    const event = new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true });
    input("paste-job-input").dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
  });

  it("expands and collapses options from the padded wrapper", () => {
    const toggle = input("model-options-toggle").querySelector<HTMLElement>(".toggle-wrapper")!;
    toggle.click();
    expect(input("model-options-list-item").classList.contains("hidden")).toBe(false);
    expect(input("toggle-button").getAttribute("aria-expanded")).toBe("true");
    toggle.click();
    expect(input("model-options-list-item").classList.contains("hidden")).toBe(true);
  });

  it("starts with editing time on and hides the minutes box while it is off", () => {
    const checkbox = input<HTMLInputElement>("editing-time-checkbox");
    const entry = input("editing-minutes-entry");
    expect(checkbox.checked).toBe(true);
    expect(entry.contains(input("editing-minutes-input"))).toBe(true);
    expect(entry.classList.contains("invisible")).toBe(false);
    checkbox.click();
    expect(entry.classList.contains("invisible")).toBe(true);
    checkbox.click();
    expect(entry.classList.contains("invisible")).toBe(false);
  });

  it("groups document settings and all model choices inside the options panel", () => {
    const panel = input("model-options-list-item");
    expect(input("document-options").querySelector(".options-heading")?.textContent).toBe("Document Output");
    expect(input("models-options").querySelector(".options-heading")?.textContent).toBe("Models");
    expect(input("document-options").contains(input("verbose-checkbox"))).toBe(true);
    for (const id of ["ai-type-select", "model-select", "screener-ai-type-select", "screener-model-select", "update-models-button"]) {
      expect(input("models-options").contains(input(id))).toBe(true);
    }
    expect(panel.contains(input("models-options"))).toBe(true);
    expect(document.querySelector('label[for="editing-time-checkbox"]')?.textContent).toBe("Inject a Document Editing Time?");
  });

  it("fills the minutes box from the editing time presets and shows the box only for Custom", () => {
    const minutes = input<HTMLInputElement>("editing-minutes-input");
    const custom = input("editing-minutes-custom");
    const preset = (value: string) => document.querySelector<HTMLButtonElement>(`#editing-presets [data-minutes="${value}"]`)!;
    expect(minutes.value).toBe("auto");
    expect(preset("auto").getAttribute("aria-pressed")).toBe("true");
    expect(custom.classList.contains("hidden")).toBe(true);
    preset("60").click();
    expect(minutes.value).toBe("60");
    expect(preset("60").classList.contains("active")).toBe(true);
    expect(preset("auto").getAttribute("aria-pressed")).toBe("false");
    preset("custom").click();
    expect(custom.classList.contains("hidden")).toBe(false);
    expect(minutes.value).toBe("");
    expect(document.activeElement).toBe(minutes);
    preset("auto").click();
    expect(minutes.value).toBe("auto");
    expect(custom.classList.contains("hidden")).toBe(true);
  });

  it("offers the author name switch, on by default, between verbose and editing time", () => {
    const switches = input("document-options").querySelectorAll<HTMLInputElement>(".switch");
    expect([...switches].map(control => control.id)).toEqual(["verbose-checkbox", "author-name-checkbox", "editing-time-checkbox"]);
    expect(input<HTMLInputElement>("author-name-checkbox").checked).toBe(true);
    expect(document.querySelector('label[for="author-name-checkbox"]')?.textContent).toBe("Inject a Document Author Name?");
  });

  it("puts the options toggle beside the upload button", () => {
    const actions = input("upload-actions");
    expect(actions.contains(input("upload-button"))).toBe(true);
    expect(actions.contains(input("model-options-toggle"))).toBe(true);
    expect(input("toggle-button").getAttribute("aria-label")).toBe("Options");
  });

  it("switches each provider independently", () => {
    const provider = input<HTMLSelectElement>("ai-type-select");
    provider.value = "claude";
    provider.dispatchEvent(new Event("change", { bubbles: true }));
    expect(input<HTMLSelectElement>("model-select").value).toBe("claude-opus-5-5");
    expect(input<HTMLSelectElement>("screener-model-select").value).toBe("gpt-6.2-sol");
  });
});

describe("browser resume row", () => {
  it("reads locally, saves text, and shows RB success state without a request", async () => {
    const resume = { fileName: "<resume>.docx", text: "Resume text", docxAuthor: null, personal: { name: "Pat Example", contact: [], otherContact: [] } };
    vi.mocked(readResumeFile).mockResolvedValue(resume);
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    const file = new File(["PK"], resume.fileName);
    const pending = readSelectedResume(file);
    expect(input("upload-status").textContent).toBe("Uploading...");
    expect(input("upload-status").style.color).toBe("");
    expect(input<HTMLButtonElement>("upload-button").disabled).toBe(true);
    expect(input("delete-resume-button").style.display).toBe("none");
    await pending;
    expect(readResumeFile).toHaveBeenCalledWith(file);
    expect(saveStoredResume).toHaveBeenCalledWith(resume);
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(input("upload-status").textContent).toBe("✓ <resume>.docx");
    expect(input("upload-status").title).toBe(resume.fileName);
    expect(input("upload-status").style.color).toBe("green");
    expect(input("upload-status").children.length).toBe(0);
    expect(input("upload-button").textContent).toBe("Change Resume");
    expect(input("delete-resume-button").style.display).toBe("inline-block");
    expect(input<HTMLButtonElement>("upload-button").disabled).toBe(false);
    vi.unstubAllGlobals();
  });

  it("deletes storage and restores RB post-delete state", () => {
    deleteResume();
    expect(clearStoredResume).toHaveBeenCalledOnce();
    expect(input("upload-button").textContent).toBe("Upload your GARBAGE resume");
    expect(input("upload-status").textContent).toBe("");
    expect(input("upload-status").style.display).toBe("none");
    expect(input("delete-resume-button").style.display).toBe("none");
    expect(input<HTMLInputElement>("upload-file-input").value).toBe("");
  });

  it("restores a saved filename on page load", () => {
    vi.mocked(loadStoredResume).mockReturnValue({ fileName: "saved.pdf", text: "Saved text", docxAuthor: null, personal: { name: "Pat Example", contact: [], otherContact: [] } });
    restoreResumeUpload();
    expect(input("upload-status").textContent).toBe("✓ saved.pdf");
    expect(input("upload-button").textContent).toBe("Change Resume");
  });

  it("shows the read error safely and reenables upload", async () => {
    vi.mocked(readResumeFile).mockRejectedValue(new Error("Only DOCX and PDF files are allowed"));
    await readSelectedResume(new File(["wrong"], "resume.txt"));
    expect(input("upload-status").textContent).toBe("✗ Only DOCX and PDF files are allowed");
    expect(input("upload-status").style.color).toBe("red");
    expect(input<HTMLButtonElement>("upload-button").disabled).toBe(false);
    expect(saveStoredResume).not.toHaveBeenCalled();
  });
});

function input<T extends HTMLElement = HTMLElement>(id: string): T {
  return document.getElementById(id) as T;
}

it("clears the previous resume when its replacement cannot be read", async () => {
  vi.mocked(loadStoredResume).mockReturnValue({ fileName: "old.pdf", text: "Old resume", docxAuthor: null, personal: { name: "Pat Example", contact: [], otherContact: [] } });
  restoreResumeUpload();
  vi.mocked(readResumeFile).mockRejectedValueOnce(new Error("Unreadable file"));
  await readSelectedResume(new File(["bad"], "new.pdf"));
  expect(clearStoredResume).toHaveBeenCalledOnce();
  expect(input("upload-status").textContent).toContain("Unreadable file");
  expect(input("upload-status").title).toBe("");
  expect(input("upload-button").dataset.uploadedFile).toBeUndefined();
});

it.each([false, true])("resets the file input after reading, failure=%s", async failure => {
  const fileInput = input<HTMLInputElement>("upload-file-input");
  Object.defineProperty(fileInput, "value", { configurable: true, writable: true, value: "C:/fakepath/resume.pdf" });
  const file = new File(["data"], "resume.pdf");
  vi.mocked(readResumeFile).mockRejectedValueOnce(new Error("Read failed"));
  if (!failure) vi.mocked(readResumeFile).mockReset().mockResolvedValue({ fileName: file.name, text: "Resume", docxAuthor: null, personal: { name: "Pat Example", contact: [], otherContact: [] } });
  await readSelectedResume(file);
  expect(fileInput.value).toBe("");
  vi.mocked(readResumeFile).mockResolvedValueOnce({ fileName: file.name, text: "Resume", docxAuthor: null, personal: { name: "Pat Example", contact: [], otherContact: [] } });
  Object.defineProperty(fileInput, "files", { value: [file] });
  fileInput.dispatchEvent(new Event("change", { bubbles: true }));
  await vi.waitFor(() => expect(input("upload-status").textContent).toContain(file.name));
  expect(readResumeFile).toHaveBeenCalledTimes(2);
});
