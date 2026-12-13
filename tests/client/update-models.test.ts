import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_MODEL_LINEUP, MODEL_OPTIONS } from "../../src/shared/models.ts";
import { buildInputForm } from "../../src/client/form.ts";
import { applyModelLineup, loadModelLineup } from "../../src/client/model-select.ts";
import { cancelAdminAuthorization, requestModelUpdate, submitAdminAuthorization } from "../../src/client/update-models.ts";

const LINEUP = {
  openai: { astra: "gpt-7-astra", sol: "gpt-7-sol", terra: "gpt-7-terra", luna: "gpt-7-luna" },
  anthropic: { fable: "claude-fable-6", opus: "claude-opus-6-1", sonnet: "claude-sonnet-6", haiku: "claude-haiku-6" },
};
const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  document.body.replaceChildren();
  vi.stubGlobal("fetch", fetchMock);
  vi.stubGlobal("alert", vi.fn());
  fetchMock.mockReset();
  applyModelLineup(DEFAULT_MODEL_LINEUP);
  cancelAdminAuthorization();
});

describe("model lineup UI", () => {
  it("puts Update Models in the collapsed options row", () => {
    document.body.append(buildInputForm());
    const row = document.getElementById("model-options-list-item")!;
    expect(row.classList.contains("hidden")).toBe(true);
    expect(row.querySelector('[data-label="update-models"]')?.textContent).toBe("Update Models");
  });

  it("replaces line models and keeps extras and matching selections", () => {
    buildSelects();
    getSelect("screener-model-select").value = "gpt-5.5";
    applyModelLineup(LINEUP);
    expect(optionValues("model-select")).toEqual(["gpt-7-astra", "gpt-7-sol", "gpt-7-terra", "gpt-7-luna", "gpt-5.5", "gpt-5.4-mini", "gpt-5.4-nano"]);
    expect(getSelect("model-select").value).toBe("gpt-7-terra");
    expect(getSelect("screener-model-select").value).toBe("gpt-5.5");
    expect(getSelect("model-select").options[1]?.text).toBe("GPT 7 Sol");
  });

  it("ignores invalid input and ids assigned to the wrong line", () => {
    buildSelects();
    applyModelLineup(null);
    applyModelLineup({ openai: { sol: "gpt-7-terra" }, anthropic: { opus: "claude-sonnet-6" } });
    const values: string[] = [];
    for (const model of MODEL_OPTIONS.chatgpt) values.push(model.value);
    expect(optionValues("model-select")).toEqual(values);
  });

  it("uses the pass default when the previous model is gone", () => {
    buildSelects();
    getSelect("model-select").append(new Option("old", "gpt-old"));
    getSelect("model-select").value = "gpt-old";
    applyModelLineup(LINEUP);
    expect(getSelect("model-select").value).toBe("gpt-7-terra");
    expect(getSelect("screener-model-select").value).toBe("gpt-7-sol");
  });

  it("preserves local choices", () => {
    buildSelects();
    getSelect("ai-type-select").value = "local";
    getSelect("model-select").replaceChildren(new Option("local", "meta-llama-3.1-8b-instruct"));
    applyModelLineup(LINEUP);
    expect(optionValues("model-select")).toEqual(["meta-llama-3.1-8b-instruct"]);
  });

  it("loads server models and keeps defaults on fetch failure", async () => {
    buildSelects();
    fetchMock.mockResolvedValueOnce(reply({ success: true, data: { lineup: LINEUP } }));
    await loadModelLineup();
    expect(getSelect("model-select").value).toBe("gpt-7-terra");
    applyModelLineup(DEFAULT_MODEL_LINEUP);
    fetchMock.mockRejectedValueOnce(new Error("offline"));
    const warning = vi.spyOn(console, "warn").mockImplementation(() => {});
    await loadModelLineup();
    expect(getSelect("model-select").value).toBe(DEFAULT_MODEL_LINEUP.openai.terra);
    warning.mockRestore();
  });
});

describe("model update flow", () => {
  it("does not post after cancel", async () => {
    fetchMock.mockResolvedValueOnce(reply({ isAdmin: true }));
    const run = requestModelUpdate();
    await clickDialog("Cancel");
    await run;
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("posts the update, renders summaries as text, and refreshes selects", async () => {
    buildSelects();
    const button = document.createElement("button");
    button.dataset.label = "update-models";
    button.textContent = "Update Models";
    document.body.append(button);
    fetchMock.mockResolvedValueOnce(reply({ isAdmin: true })).mockResolvedValueOnce(streamUpdate({
      success: true, message: "terra updated <img src=x>",
      data: { lineup: LINEUP, changes: [{ provider: "openai", line: "terra", from: "gpt-6.1-terra", to: "gpt-7-terra" }], skipped: [{ id: "claude-opus-7", reason: "structured outputs not supported" }], errors: [{ provider: "openai", message: "timeout" }] },
    }, ["Checking OpenAI's model list…"]));
    const run = requestModelUpdate();
    await clickDialog("Update Models");
    await waitForTitle("Models updated");
    expect(document.querySelector(".loading-step")?.textContent).toBe("Checking OpenAI's model list…");
    expect(document.getElementById("loading-overlay")?.classList.contains("active")).toBe(false);
    expect(fetchMock).toHaveBeenCalledWith("/update-models", expect.objectContaining({ method: "POST", body: JSON.stringify({ route: "/update-models" }) }));
    expect(dialog().textContent).toContain("terra updated <img src=x>");
    expect(dialog().querySelector("img")).toBeNull();
    expect(dialog().textContent).toContain("Not switched: claude-opus-7 (structured outputs not supported)");
    expect(dialog().textContent).toContain("Provider error - openai: timeout");
    expect(dialog().textContent).toContain("OpenAI terra: gpt-7-terra (switched from gpt-6.1-terra)");
    expect(dialog().textContent).toContain("Anthropic opus: claude-opus-6-1 (no change)");
    expect(getSelect("model-select").value).toBe("gpt-7-terra");
    expect(button.disabled).toBe(false);
    expect(button.textContent).toBe("Update Models");
    await clickDialog("OK");
    await run;
  });

  it("shows a failed update without changing models", async () => {
    buildSelects();
    fetchMock.mockResolvedValueOnce(reply({ isAdmin: true })).mockResolvedValueOnce(streamUpdate({ success: false, message: "Provider unavailable", data: { errors: [{ provider: "anthropic", message: "403" }] } }));
    const run = requestModelUpdate();
    await clickDialog("Update Models");
    await waitForTitle("Update Models failed");
    expect(dialog().textContent).toContain("Provider unavailable");
    expect(dialog().textContent).toContain("Provider error - anthropic: 403");
    expect(getSelect("model-select").value).toBe(DEFAULT_MODEL_LINEUP.openai.terra);
    await clickDialog("OK");
    await run;
  });

  it("shows a network failure", async () => {
    fetchMock.mockResolvedValueOnce(reply({ isAdmin: true })).mockRejectedValueOnce(new Error("offline"));
    const run = requestModelUpdate();
    await clickDialog("Update Models");
    await waitForTitle("Update Models failed");
    expect(dialog().textContent).toContain("Could not reach the server");
    await clickDialog("OK");
    await run;
  });
});

describe("admin authorization", () => {
  it("opens the update-only authorization modal and checks once for simultaneous clicks", async () => {
    fetchMock.mockResolvedValue(reply({ isAdmin: false }));
    await Promise.all([requestModelUpdate(), requestModelUpdate()]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(adminModal().classList.contains("active")).toBe(true);
    expect(adminModal().textContent).toContain("⚠️ Authorization Required to Update Models ⚠️");
    expect(document.getElementById("dialog-modal-overlay")).toBeNull();
  });

  it("resumes confirmation after the right password", async () => {
    fetchMock.mockResolvedValueOnce(reply({ isAdmin: false })).mockResolvedValueOnce(reply({ success: true })).mockResolvedValueOnce(streamUpdate({ success: true, message: "ok", data: { lineup: LINEUP } }));
    await requestModelUpdate();
    getAdminInput().value = "right";
    const resumed = submitAdminAuthorization();
    await clickDialog("Update Models");
    await waitForTitle("Models updated");
    expect(adminModal().classList.contains("active")).toBe(false);
    expect(getAdminInput().value).toBe("");
    await clickDialog("OK");
    await resumed;
  });

  it("alerts on a wrong password without updating", async () => {
    fetchMock.mockResolvedValueOnce(reply({ isAdmin: false })).mockResolvedValueOnce(reply({ success: false, redirect: "/401" }));
    await requestModelUpdate();
    getAdminInput().value = "wrong";
    await submitAdminAuthorization();
    expect(alert).toHaveBeenCalledWith("Invalid admin password");
    expect(adminModal().classList.contains("active")).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("alerts the server's rate-limit message instead of a wrong-password message", async () => {
    fetchMock.mockResolvedValueOnce(reply({ isAdmin: false })).mockResolvedValueOnce(reply({ success: false, message: "Too many attempts. Try again in 15 minutes." }, 429));
    await requestModelUpdate();
    getAdminInput().value = "any";
    await submitAdminAuthorization();
    expect(alert).toHaveBeenCalledWith("Too many attempts. Try again in 15 minutes.");
  });

  it("clears the pending update on cancel", async () => {
    fetchMock.mockResolvedValueOnce(reply({ isAdmin: false })).mockResolvedValueOnce(reply({ success: true }));
    await requestModelUpdate();
    cancelAdminAuthorization();
    getAdminInput().value = "right";
    await submitAdminAuthorization();
    expect(adminModal().classList.contains("active")).toBe(false);
    expect(document.getElementById("dialog-modal-overlay")).toBeNull();
  });

  it("reopens authorization for a 403 update reply", async () => {
    fetchMock.mockResolvedValueOnce(reply({ isAdmin: true })).mockResolvedValueOnce(reply({ success: false, message: "Admin authorization required" }, 403));
    const run = requestModelUpdate();
    await clickDialog("Update Models");
    await run;
    expect(adminModal().classList.contains("active")).toBe(true);
    expect(document.getElementById("dialog-modal-overlay")).toBeNull();
  });

  it("toggles the admin password and submits with Enter", async () => {
    fetchMock.mockResolvedValueOnce(reply({ isAdmin: false })).mockResolvedValueOnce(reply({ success: false }));
    await requestModelUpdate();
    adminModal().querySelector<HTMLButtonElement>(".password-toggle-btn")!.click();
    expect(getAdminInput().type).toBe("text");
    getAdminInput().value = "wrong";
    const key = new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true });
    getAdminInput().dispatchEvent(key);
    await vi.waitFor(() => expect(alert).toHaveBeenCalled());
    expect(key.defaultPrevented).toBe(true);
  });
});

function streamUpdate(result: unknown, progress: string[] = []): Response {
  let body = "";
  for (const message of progress) body += JSON.stringify({ type: "progress", message }) + "\n";
  body += JSON.stringify({ type: "done", result }) + "\n";
  return new Response(body, { headers: { "Content-Type": "application/x-ndjson" } });
}

function reply(body: unknown, status = 200): Response {
  return { ok: status >= 200 && status < 300, status, json: async () => body } as Response;
}

function buildSelects(): void {
  document.body.append(buildInputForm());
  applyModelLineup(DEFAULT_MODEL_LINEUP);
}

function getSelect(id: string): HTMLSelectElement {
  return document.getElementById(id) as HTMLSelectElement;
}

function optionValues(id: string): string[] {
  const values: string[] = [];
  for (const option of getSelect(id).options) values.push(option.value);
  return values;
}

function dialog(): HTMLElement {
  return document.getElementById("dialog-modal-overlay")!;
}

function adminModal(): HTMLElement {
  return document.getElementById("admin-auth-modal-overlay")!;
}

function getAdminInput(): HTMLInputElement {
  return document.getElementById("admin-auth-modal-input") as HTMLInputElement;
}

async function clickDialog(label: string): Promise<void> {
  await vi.waitFor(() => expect(dialog()).not.toBeNull());
  for (const button of dialog().querySelectorAll("button")) {
    if (button.textContent === label) { button.click(); return; }
  }
  throw new Error(`Dialog button missing: ${label}`);
}

async function waitForTitle(title: string): Promise<void> {
  await vi.waitFor(() => expect(dialog()?.querySelector(".modal-title")?.textContent).toBe(title));
}
