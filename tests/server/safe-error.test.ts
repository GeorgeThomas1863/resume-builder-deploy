import { expect, it } from "vitest";
import { describeSafeFailure } from "../../src/server/safe-error.ts";
import type { SubmitRequest } from "../../src/shared/resume-types.ts";

const request: SubmitRequest = { resumeText: "PRIVATE_RESUME", jobInput: "PRIVATE_JOB", aiType: "local", modelType: "builder", screenerAiType: "chatgpt", screenerModelType: "screen", serviceTier: "default", maxTokens: 1000, temperature: 1, verbose: false };

it("preserves SDK error names without including provider free text", () => {
  const error = new Error(`Provider details: ${request.resumeText} ${request.jobInput}`);
  error.name = "ProviderUnavailableError";
  expect(describeSafeFailure(error, request)).toBe("ProviderUnavailableError");
});

it.each([null, undefined, "provider free text", { status: 429 }])("describes non-Error values as unknown: %j", error => {
  expect(describeSafeFailure(error, request)).toBe("UnknownError");
});

it.each([99, 600, 429.5, "429", NaN])("ignores invalid status %s", status => {
  expect(describeSafeFailure(Object.assign(new Error("private"), { status }), request)).toBe("Error");
});

it("uses the cause status when the direct status is invalid", () => {
  const error = Object.assign(new Error("private", { cause: { status: 503 } }), { status: 0 });
  expect(describeSafeFailure(error, request)).toBe("Error status=503");
});

it.each([["local", "builder"], ["chatgpt", "screen"]])("retains only the known %s request prefix", (provider, model) => {
  const prefix = `${provider} request failed for ${model}`;
  const error = Object.assign(new Error(`${prefix}: ${request.resumeText} ${request.jobInput}`), { status: 429 });
  expect(describeSafeFailure(error, request)).toBe(`Error status=429; ${prefix}`);
});

it("rejects a prefix that only partially matches the model", () => {
  const error = new Error("chatgpt request failed for screen-other: private provider details");
  expect(describeSafeFailure(error, request)).toBe("Error");
});
