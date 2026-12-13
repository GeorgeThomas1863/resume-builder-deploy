import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { saveStoredResume } from "../../src/client/resume-input.ts";
import { submitResume } from "../../src/client/submit.ts";
import { displayLoading, displayLoadingStep, displayResult, removeLoading } from "../../src/client/loading.ts";
import { buildResumeDocx } from "../../src/client/resume-docx.ts";
import { applyDocxMetadata } from "../../src/client/docx-metadata.ts";
import { downloadBlob } from "../../src/client/download.ts";

vi.mock("../../src/client/resume-docx.ts", () => ({ buildResumeDocx: vi.fn() }));
vi.mock("../../src/client/download.ts", () => ({ downloadBlob: vi.fn() }));
vi.mock("../../src/client/docx-metadata.ts", async (importOriginal) => {
  const original = await importOriginal<typeof import("../../src/client/docx-metadata.ts")>();
  return { ...original, applyDocxMetadata: vi.fn() };
});

const personal = { name: "Alex Test", contact: ["alex@example.test"], otherContact: [] };
const resume = { summary: "", experience: [], education: [], skills: [], targetCompany: "Example", targetTitle: "Engineer" };
let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  vi.useFakeTimers();
  document.body.replaceChildren();
  localStorage.clear();
  buildControls();
  fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  vi.stubGlobal("alert", vi.fn());
  vi.mocked(buildResumeDocx).mockResolvedValue(new Blob(["document"]));
  vi.mocked(applyDocxMetadata).mockImplementation(async (blob) => blob);
});

afterEach(() => {
  removeLoading();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("browser submission", () => {
  it("posts resume text as JSON and downloads the generated Word file", async () => {
    saveStoredResume({ fileName: "source.docx", text: "Stored resume text", docxAuthor: null, personal });
    fetchMock.mockResolvedValueOnce(streamReply([{ type: "done", resume }]));
    fetchMock.mockResolvedValueOnce(Response.json({ coreXml: null, appXml: null }));
    await submitResume();
    const [route, options] = fetchMock.mock.calls[0]!;
    expect(route).toBe("/submit");
    expect(options.headers).toEqual({ "Content-Type": "application/json" });
    expect(JSON.parse(options.body)).toEqual({ resumeText: "Stored resume text", jobInput: "Job description", aiType: "chatgpt", modelType: "gpt-6.1-terra", screenerAiType: "chatgpt", screenerModelType: "gpt-6.2-sol", verbose: true });
    expect(buildResumeDocx).toHaveBeenCalledWith(resume, personal, true);
    expect(applyDocxMetadata).toHaveBeenCalledWith(expect.any(Blob), { template: { coreXml: null, appXml: null }, editingTime: { include: true, minutes: null }, authorName: "Alex Test" });
    expect(downloadBlob).toHaveBeenCalledWith(expect.any(Blob), expect.stringMatching(/^Example_Engineer_Resume_Test_\w{3}\d{4}\.docx$/));
    expect(document.getElementById("run-result-message")?.textContent).toMatch(/^Success — downloaded Example_/);
    const downloadAgain = document.querySelector<HTMLButtonElement>(".run-result-download-btn")!;
    expect(downloadAgain.hidden).toBe(false);
    downloadAgain.click();
    expect(downloadBlob).toHaveBeenCalledTimes(2);
    expect(vi.mocked(downloadBlob).mock.calls[1]).toEqual(vi.mocked(downloadBlob).mock.calls[0]);
  });

  it("still downloads when the metadata template cannot be loaded", async () => {
    saveStoredResume({ fileName: "source.docx", text: "Stored resume text", docxAuthor: null, personal });
    vi.spyOn(console, "warn").mockImplementation(() => {});
    fetchMock.mockResolvedValueOnce(streamReply([{ type: "done", resume }]));
    fetchMock.mockResolvedValueOnce(Response.json({ success: false, error: "Not authenticated" }, { status: 401 }));
    await submitResume();
    expect(applyDocxMetadata).toHaveBeenCalledWith(expect.any(Blob), { template: { coreXml: null, appXml: null }, editingTime: { include: true, minutes: null }, authorName: "Alex Test" });
    expect(downloadBlob).toHaveBeenCalledOnce();
    expect(document.getElementById("run-result-message")?.textContent).toMatch(/^Success — downloaded /);
  });

  it("ignores a second submit while a run is in progress", async () => {
    saveStoredResume({ fileName: "source.docx", text: "Stored resume text", docxAuthor: null, personal });
    fetchMock.mockResolvedValueOnce(streamReply([{ type: "done", resume }]));
    fetchMock.mockResolvedValueOnce(Response.json({ coreXml: null, appXml: null }));
    const first = submitResume();
    await submitResume();
    await first;
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[0]![0]).toBe("/submit");
    expect(downloadBlob).toHaveBeenCalledOnce();
  });

  it("validates job description before editing time or stored resume", async () => {
    setValue("paste-job-input", "  ");
    setValue("editing-minutes-input", "invalid");
    await submitResume();
    expect(alert).toHaveBeenCalledWith("You forgot to input a job description. Please paste it in the big stupid box and try again.");
    expect(document.getElementById("loading-overlay")).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("shows editing validation before checking for a stored resume", async () => {
    setValue("editing-minutes-input", "-1");
    await submitResume();
    expect(document.getElementById("run-result-message")?.textContent).toBe('Document editing time must be "auto" or a whole number of minutes from 0 to 1000000.');
    expect(alert).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("clears the last run's steps before showing an editing validation error", async () => {
    displayLoading("Previous run");
    displayLoadingStep("Writing a tailored draft…");
    removeLoading();
    setValue("editing-minutes-input", "-1");
    await submitResume();
    expect(document.getElementById("run-result-message")?.textContent).toBe('Document editing time must be "auto" or a whole number of minutes from 0 to 1000000.');
    expect(document.getElementById("loading-steps")?.children.length).toBe(0);
  });

  it("leaves editing time out and ignores the minutes box when the editing time checkbox is off", async () => {
    saveStoredResume({ fileName: "source.docx", text: "Stored resume text", docxAuthor: null, personal });
    (document.getElementById("editing-time-checkbox") as HTMLInputElement).checked = false;
    setValue("editing-minutes-input", "not a number");
    fetchMock.mockResolvedValueOnce(streamReply([{ type: "done", resume }]));
    fetchMock.mockResolvedValueOnce(Response.json({ coreXml: null, appXml: null }));
    await submitResume();
    expect(applyDocxMetadata).toHaveBeenCalledWith(expect.any(Blob), { template: { coreXml: null, appXml: null }, editingTime: { include: false, minutes: null }, authorName: "Alex Test" });
    expect(downloadBlob).toHaveBeenCalledOnce();
  });

  it.each([
    ["the Word upload's own name", "Leo Editor", true, "Leo Editor"],
    ["the name on the resume when the upload names nobody (PDFs, nameless Word files)", null, true, "Alex Test"],
    ["no author when the switch is off", "Leo Editor", false, null],
  ])("sets the finished document's author to %s", async (_case, docxAuthor, inject, expected) => {
    saveStoredResume({ fileName: "source.docx", text: "Stored resume text", docxAuthor, personal });
    (document.getElementById("author-name-checkbox") as HTMLInputElement).checked = inject;
    fetchMock.mockResolvedValueOnce(streamReply([{ type: "done", resume }]));
    fetchMock.mockResolvedValueOnce(Response.json({ coreXml: null, appXml: null }));
    await submitResume();
    expect(vi.mocked(applyDocxMetadata).mock.calls[0]![1].authorName).toBe(expected);
  });

  it("sends the resume with the name and contact details replaced, then puts them back in the document", async () => {
    saveStoredResume({ fileName: "source.docx", text: "Alex Test\nalex@example.test | 555-123-4567\nFounded Test Labs", docxAuthor: null, personal });
    const aiResume = { ...resume, summary: "Founder of [LAST_NAME] Labs; reach [CONTACT_1]" };
    fetchMock.mockResolvedValueOnce(streamReply([{ type: "done", resume: aiResume }]));
    fetchMock.mockResolvedValueOnce(Response.json({ coreXml: null, appXml: null }));
    await submitResume();
    const sentText = JSON.parse(fetchMock.mock.calls[0]![1].body).resumeText;
    expect(sentText).toBe("[NAME]\n[CONTACT_1] | [CONTACT_2]\nFounded [LAST_NAME] Labs");
    expect(vi.mocked(buildResumeDocx).mock.calls[0]![0].summary).toBe("Founder of Test Labs; reach alex@example.test");
  });

  it("shows the three named steps, all ticked when the run finishes", async () => {
    saveStoredResume({ fileName: "source.docx", text: "Alex Test\nalex@example.test", docxAuthor: null, personal });
    fetchMock.mockResolvedValueOnce(streamReply([
      { type: "progress", message: "Writing a tailored draft with gpt-6.1-terra…" },
      { type: "done", resume },
    ], 7));
    fetchMock.mockResolvedValueOnce(Response.json({ coreXml: null, appXml: null }));
    await submitResume();
    expect(document.querySelector(".loading-text")?.textContent).toBe("Your new resume is ready (you're welcome)");
    expect(document.querySelector(".loading-subtitle")?.textContent).toBe("Usually takes 60-90 seconds total inshaAllah.");
    expect(rowStates()).toEqual(["done", "done", "done"]);
    expect(document.querySelectorAll(".loading-row-label")[2]?.textContent).toBe("Building your finished resume");
  });

  it("alerts when there is no stored resume", async () => {
    await submitResume();
    expect(alert).toHaveBeenCalledWith("You forgot to upload a resume. Please upload a resume and try again.");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    ["network", "Run failed: could not reach the server"],
    ["server", "Run failed: server error (503)"],
    ["error", "Provider unavailable"],
    ["invalid", "Resume build failed: the server stopped before finishing"],
    ["stream error", "Failed to generate resume: provider down"],
    ["build", "Resume build failed: broken document"],
  ])("shows the expected %s failure", async (failure, message) => {
    saveStoredResume({ fileName: "source.pdf", text: "resume", docxAuthor: null, personal });
    configureFailure(failure);
    await submitResume();
    expect(document.getElementById("run-result-message")?.textContent).toBe(message);
    expect(downloadBlob).not.toHaveBeenCalled();
    expect(document.querySelector<HTMLButtonElement>(".run-result-download-btn")?.hidden).toBe(true);
  });
});

describe("loading overlay", () => {
  it("shows the given headline and safely renders result text", () => {
    displayLoading("Checking things");
    expect(document.querySelector(".loading-text")?.textContent).toBe("Checking things");
    displayResult("<img src=x onerror=alert(1)>", false);
    expect(document.querySelector("#run-result-message img")).toBeNull();
    vi.advanceTimersByTime(15000);
    expect(document.getElementById("loading-overlay")?.classList.contains("active")).toBe(true);
    (document.querySelector(".run-result-ok-btn") as HTMLButtonElement).click();
    expect(document.getElementById("loading-overlay")?.classList.contains("active")).toBe(false);
  });

  it("ticks off each named stage as the server's messages arrive", () => {
    displayLoading("Fixing your garbage", { stages: ["Draft", "Check", "Build"] });
    expect(rowStates()).toEqual(["pending", "pending", "pending"]);
    displayLoadingStep("Writing a tailored draft with builder…");
    displayLoadingStep("First draft done in 24s. Checking it against the job with screen…");
    expect(rowStates()).toEqual(["done", "active", "pending"]);
    expect(rowDetails()).toEqual(["First draft done in 24s", "Checking it against the job with screen…", ""]);
    displayLoadingStep("The checking pass failed, so you are getting the first draft.");
    expect(rowStates()).toEqual(["done", "done", "active"]);
    expect(rowDetails()[1]).toBe("The checking pass failed, so you are getting the first draft.");
    displayResult("Success", true);
    expect(rowStates()).toEqual(["done", "done", "done"]);
    expect(rowDetails()[2]).toBe("");
  });

  it("marks the stage a run failed on and shows the error title", () => {
    displayLoading("Fixing your garbage", { stages: ["Draft", "Check", "Build"] });
    displayLoadingStep("Writing a tailored draft with builder…");
    displayResult("Provider unavailable", false);
    expect(rowStates()).toEqual(["failed", "pending", "pending"]);
    expect(document.querySelector(".loading-text")?.textContent).toBe("Something went wrong");
  });

  it("shows the elapsed time while running and hides it with the result", () => {
    displayLoading("Fixing your garbage");
    vi.advanceTimersByTime(65000);
    expect(document.querySelector(".loading-timer")?.textContent).toBe("1:05 elapsed");
    displayResult("Success", true);
    expect(document.querySelector(".loading-timer")?.textContent).toBe("");
  });

  it("keeps a success open until Done is clicked, then resets the next loading state", () => {
    displayResult("Success", true);
    vi.advanceTimersByTime(600000);
    expect(document.getElementById("loading-overlay")?.classList.contains("active")).toBe(true);
    (document.querySelector(".run-result-ok-btn") as HTMLButtonElement).click();
    expect(document.getElementById("loading-overlay")?.classList.contains("active")).toBe(false);
    displayLoading("Checking things");
    expect(document.getElementById("loading-overlay")?.classList.contains("result-mode")).toBe(false);
  });
});

function rowStates(): string[] {
  const states: string[] = [];
  for (const row of document.querySelectorAll<HTMLElement>(".loading-row")) states.push(row.dataset.state ?? "");
  return states;
}

function rowDetails(): string[] {
  const details: string[] = [];
  for (const detail of document.querySelectorAll(".loading-row .loading-step")) details.push(detail.textContent ?? "");
  return details;
}

// Splits the body into small chunks so events arrive across several reads, as they do from a real server.
function streamReply(events: unknown[], chunkSize = 1000): Response {
  let body = "";
  for (const event of events) body += JSON.stringify(event) + "\n";
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (let i = 0; i < body.length; i += chunkSize) controller.enqueue(encoder.encode(body.slice(i, i + chunkSize)));
      controller.close();
    },
  });
  return new Response(stream, { headers: { "Content-Type": "application/x-ndjson" } });
}

function configureFailure(failure: string): void {
  if (failure === "network") fetchMock.mockRejectedValueOnce(new Error("offline"));
  if (failure === "server") fetchMock.mockResolvedValueOnce(new Response("not JSON", { status: 503 }));
  if (failure === "error") fetchMock.mockResolvedValueOnce(Response.json({ error: "Provider unavailable" }, { status: 500 }));
  if (failure === "invalid") fetchMock.mockResolvedValueOnce(streamReply([{ type: "progress", message: "Writing" }]));
  if (failure === "stream error") fetchMock.mockResolvedValueOnce(streamReply([{ type: "error", error: "Failed to generate resume: provider down" }]));
  if (failure !== "build") return;
  fetchMock.mockResolvedValueOnce(streamReply([{ type: "done", resume }]));
  vi.mocked(buildResumeDocx).mockRejectedValueOnce(new Error("broken document"));
}

function buildControls(): void {
  const values = { "paste-job-input": "Job description", "editing-minutes-input": "auto", "ai-type-select": "chatgpt", "model-select": "gpt-6.1-terra", "screener-ai-type-select": "chatgpt", "screener-model-select": "gpt-6.2-sol" };
  for (const [id, value] of Object.entries(values)) {
    const input = document.createElement("input");
    input.id = id;
    input.value = value;
    document.body.append(input);
  }
  for (const id of ["verbose-checkbox", "author-name-checkbox", "editing-time-checkbox"]) {
    const checkbox = document.createElement("input");
    checkbox.id = id;
    checkbox.type = "checkbox";
    checkbox.checked = true;
    document.body.append(checkbox);
  }
}

function setValue(id: string, value: string): void {
  (document.getElementById(id) as HTMLInputElement).value = value;
}
