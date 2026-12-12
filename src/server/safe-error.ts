import type { SubmitRequest } from "../shared/resume-types.ts";

export function describeSafeFailure(error: unknown, request: SubmitRequest): string {
  if (!(error instanceof Error)) return "UnknownError";
  const name = error.name;
  const status = readErrorStatus(error) ?? readErrorStatus(error.cause);
  let detail = name + (status === undefined ? "" : ` status=${status}`);
  for (const [provider, model] of [[request.aiType, request.modelType], [request.screenerAiType, request.screenerModelType]]) {
    const prefix = `${provider} request failed for ${model}`;
    if (!error.message.startsWith(prefix + ":")) continue;
    detail += `; ${prefix}`;
    break;
  }
  return detail;
}

function readErrorStatus(error: unknown): number | undefined {
  if (!error || typeof error !== "object" || !("status" in error)) return undefined;
  const status = error.status;
  return typeof status === "number" && Number.isInteger(status) && status >= 100 && status <= 599 ? status : undefined;
}
