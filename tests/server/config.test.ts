import { describe, expect, it } from "vitest";
import { loadConfig } from "../../src/server/config.ts";

const requiredEnv = { PORT: "3000", SESSION_SECRET: "test-secret", PW: "test-site", ADMIN_PW: "test-admin" };

describe("loadConfig", () => {
  it("applies defaults and freezes the result", () => {
    const config = loadConfig(requiredEnv);
    expect(config.port).toBe(3000);
    expect(config.host).toBe("127.0.0.1");
    expect(config.nodeEnv).toBe("development");
    expect(config.modelLineupPath).toBe("config/model-lineup.json");
    expect(config.injectDocDefaultPath).toBeUndefined();
    expect(config.openaiApiKey).toBeUndefined();
    expect(config.logSentData).toBe(false);
    expect(Object.isFrozen(config)).toBe(true);
  });

  for (const name of ["PORT", "SESSION_SECRET", "PW", "ADMIN_PW"] as const) {
    it(`names missing ${name}`, () => {
      expect(() => loadConfig({ ...requiredEnv, [name]: undefined })).toThrow(`Missing required environment variable: ${name}`);
      expect(() => loadConfig({ ...requiredEnv, [name]: "" })).toThrow(`Missing required environment variable: ${name}`);
    });
  }

  it("uses supplied environment values over defaults and snapshots them", () => {
    const env = {
      PORT: "4321", HOST: "0.0.0.0", SESSION_SECRET: "shell-secret", PW: "shell-site", ADMIN_PW: "shell-admin",
      NODE_ENV: "production", OPENAI_API_KEY: "fake-openai", OPENAI_API_BASE_URL: "https://openai.example/v1",
      ANTHROPIC_API_KEY: "fake-anthropic", LOCAL_API_KEY: "fake-local", LOCAL_API_BASE_URL: "http://localhost:1234/v1",
      MODEL_LINEUP_PATH: "custom/lineup.json", INJECT_DOC_DEFAULT_PATH: "custom/template.docx", LOG_SENT_DATA: "on",
    };
    const config = loadConfig(env);
    expect(config).toEqual({
      port: 4321, host: env.HOST, sessionSecret: env.SESSION_SECRET, pw: env.PW, adminPw: env.ADMIN_PW,
      nodeEnv: env.NODE_ENV, openaiApiKey: env.OPENAI_API_KEY, openaiApiBaseUrl: env.OPENAI_API_BASE_URL,
      anthropicApiKey: env.ANTHROPIC_API_KEY, localApiKey: env.LOCAL_API_KEY, localApiBaseUrl: env.LOCAL_API_BASE_URL,
      modelLineupPath: env.MODEL_LINEUP_PATH, injectDocDefaultPath: env.INJECT_DOC_DEFAULT_PATH, logSentData: true,
    });
    env.HOST = "changed";
    expect(config.host).toBe("0.0.0.0");
  });

  it.each([["ON", true], ["true", true], ["1", true], ["off", false], ["false", false], ["0", false], ["", false]])("reads LOG_SENT_DATA=%s as %s", (value, expected) => {
    expect(loadConfig({ ...requiredEnv, LOG_SENT_DATA: value }).logSentData).toBe(expected);
  });

  it("rejects a LOG_SENT_DATA value that is neither on nor off", () => {
    expect(() => loadConfig({ ...requiredEnv, LOG_SENT_DATA: "maybe" })).toThrow("Invalid environment variable: LOG_SENT_DATA must be on or off");
  });

  for (const port of ["abc", "0", "65536", "3000.5"]) {
    it(`rejects invalid port ${port}`, () => {
      expect(() => loadConfig({ ...requiredEnv, PORT: port })).toThrow("Invalid environment variable: PORT");
    });
  }
});
