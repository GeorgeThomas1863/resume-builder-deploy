import { createRedactor, type Label, type Redactor, type Span } from "@newmean-ai/pii";
import { PII_MODEL_PATH, PII_MODEL_SIZE, PII_MODEL_VARIANT } from "../shared/pii-model-files.ts";

// start: where the value begins in the text
export type PiiMatch = { label: Label; value: string; start: number };

// The model loads from our own static files, never a third party; scripts/fetch-pii-model.ts puts them there
export const CONTACT_LABELS: Label[] = ["EMAIL", "PHONE", "ADDRESS", "URL", "URL_L2", "USERNAME"];
const DETECTED_LABELS: Label[] = ["PERSON", ...CONTACT_LABELS];
let redactorPromise: Promise<Redactor> | undefined;

export function preloadPiiModel(): void {
  loadRedactor().catch((error) => console.warn(`Personal details model failed to load: ${readErrorMessage(error)}`));
}

// A model that fails to load or run must not block uploads: the rule-based detection still runs without it
export async function findPiiMatches(text: string): Promise<PiiMatch[]> {
  try {
    const redactor = await loadRedactor();
    return readMatches(text, await redactor.detect(text));
  } catch (error) {
    console.warn(`Personal details model skipped, using rules only: ${readErrorMessage(error)}`);
    return [];
  }
}

// A failed load is forgotten so the next upload tries again
function loadRedactor(): Promise<Redactor> {
  const options = { size: PII_MODEL_SIZE, variant: PII_MODEL_VARIANT, modelUrl: PII_MODEL_PATH, labels: DETECTED_LABELS } as const;
  redactorPromise ??= createRedactor(options).catch((error: unknown) => {
    redactorPromise = undefined;
    throw error;
  });
  return redactorPromise;
}

function readMatches(text: string, spans: Span[]): PiiMatch[] {
  const matches: PiiMatch[] = [];
  for (const span of spans) {
    const value = text.slice(span.start, span.end).trim();
    if (value && DETECTED_LABELS.includes(span.label as Label)) matches.push({ label: span.label as Label, value, start: span.start });
  }
  return matches;
}

function readErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
