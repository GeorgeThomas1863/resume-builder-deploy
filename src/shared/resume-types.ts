import type { Provider } from "./models.ts";

export interface AiResume {
  summary: string;
  experience: { role: string; company: string; timeframe: string; bullets: string[]; scope?: string }[];
  education: { degree: string; school: string; timeframe: string }[];
  skills: { category: string; items: string[] }[];
  targetCompany: string;
  targetTitle: string;
  headline?: string;
  audit?: string;
}

export interface SubmitRequest {
  resumeText: string;
  jobInput: string;
  aiType: Provider;
  modelType: string;
  screenerAiType: Provider;
  screenerModelType: string;
  verbose: boolean;
}

export type SubmitResponse = { success: true; resume: AiResume } | { success: false; error: string };

// POST /submit answers a valid request with one JSON event per line while the AI passes run.
export type SubmitProgressEvent = { type: "progress"; message: string } | { type: "audit"; audit: string };
export type SubmitEvent = SubmitProgressEvent | { type: "done"; resume: AiResume } | { type: "error"; error: string };

export interface MetadataTemplate {
  coreXml: string | null;
  appXml: string | null;
}
