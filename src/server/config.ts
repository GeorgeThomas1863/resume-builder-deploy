export interface Config {
  readonly port: number;
  readonly host: string;
  readonly sessionSecret: string;
  readonly pw: string;
  readonly adminPw: string;
  readonly nodeEnv: string;
  readonly openaiApiKey: string | undefined;
  readonly openaiApiBaseUrl: string | undefined;
  readonly anthropicApiKey: string | undefined;
  readonly localApiKey: string | undefined;
  readonly localApiBaseUrl: string | undefined;
  readonly modelLineupPath: string;
  readonly injectDocDefaultPath: string | undefined;
  readonly logSentData: boolean;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Readonly<Config> {
  return Object.freeze({
    port: parsePort(requireVariable(env.PORT, "PORT")),
    host: env.HOST || "127.0.0.1",
    sessionSecret: requireVariable(env.SESSION_SECRET, "SESSION_SECRET"),
    pw: requireVariable(env.PW, "PW"),
    adminPw: requireVariable(env.ADMIN_PW, "ADMIN_PW"),
    nodeEnv: env.NODE_ENV || "development",
    openaiApiKey: env.OPENAI_API_KEY,
    openaiApiBaseUrl: env.OPENAI_API_BASE_URL,
    anthropicApiKey: env.ANTHROPIC_API_KEY,
    localApiKey: env.LOCAL_API_KEY,
    localApiBaseUrl: env.LOCAL_API_BASE_URL,
    modelLineupPath: env.MODEL_LINEUP_PATH || "config/model-lineup.json",
    injectDocDefaultPath: env.INJECT_DOC_DEFAULT_PATH,
    logSentData: parseSwitch(env.LOG_SENT_DATA, "LOG_SENT_DATA"),
  });
}

function requireVariable(value: string | undefined, name: string): string {
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
  return value;
}

// Unset means off. A value that is neither on nor off stops startup rather than guessing.
function parseSwitch(value: string | undefined, name: string): boolean {
  const normalized = (value ?? "").trim().toLowerCase();
  if (["on", "true", "1", "yes"].includes(normalized)) return true;
  if (["", "off", "false", "0", "no"].includes(normalized)) return false;
  throw new Error(`Invalid environment variable: ${name} must be on or off`);
}

function parsePort(value: string): number {
  const port = Number(value);
  if (!/^\d+$/.test(value) || !Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("Invalid environment variable: PORT must be an integer from 1 to 65535");
  }
  return port;
}
