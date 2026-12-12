import type { Provider, ServiceTier } from "./models.ts";

export interface AiResume {
  name: string;
  contact: string[];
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
  serviceTier: ServiceTier;
  maxTokens: number;
  temperature: number;
  verbose: boolean;
}

export type SubmitResponse = { success: true; resume: AiResume } | { success: false; error: string };

export interface MetadataTemplate {
  coreXml: string | null;
  appXml: string | null;
}
