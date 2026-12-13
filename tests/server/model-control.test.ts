import type { Request, Response } from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../src/server/model-lineup.ts", () => ({ updateModelLineup: vi.fn(), getModelLineup: vi.fn(), getModelLineupUpdatedAt: vi.fn() }));

import { requireAdminJson } from "../../src/server/auth.ts";
import { modelLineupController, updateModelsController } from "../../src/server/model-control.ts";
import { getModelLineup, getModelLineupUpdatedAt, updateModelLineup } from "../../src/server/model-lineup.ts";

const makeRes = () => ({ status: vi.fn().mockReturnThis(), json: vi.fn() }) as unknown as Response;

describe("updateModelsController", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, "log").mockImplementation(() => {});
  });

  it("streams progress, then the result, whatever the result says", async () => {
    const result = { success: false, code: 409, message: "busy" };
    vi.mocked(updateModelLineup).mockImplementationOnce(async report => {
      report("Checking OpenAI's model list…");
      return result;
    });
    const res = makeStreamRes();
    await updateModelsController({} as Request, res);
    expect(res.status).toHaveBeenCalledWith(200);
    expect(readWritten(res)).toEqual([
      { type: "progress", message: "Checking OpenAI's model list…" },
      { type: "done", result },
    ]);
    expect(res.end).toHaveBeenCalled();
  });

  it("sends a failed result when the update throws", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(updateModelLineup).mockRejectedValueOnce(new Error("boom"));
    const res = makeStreamRes();
    await updateModelsController({} as Request, res);
    expect(readWritten(res)).toEqual([{ type: "done", result: { success: false, message: "boom" } }]);
  });
});

function makeStreamRes(): Response {
  return { status: vi.fn().mockReturnThis(), setHeader: vi.fn(), flushHeaders: vi.fn(), write: vi.fn(), end: vi.fn() } as unknown as Response;
}

function readWritten(res: Response): unknown[] {
  const events: unknown[] = [];
  for (const [chunk] of vi.mocked(res.write).mock.calls) events.push(JSON.parse(String(chunk)));
  return events;
}

describe("modelLineupController", () => {
  it("returns the stored lineup", async () => {
    const lineup = { openai: { sol: "gpt-5.6-sol" }, anthropic: { opus: "claude-opus-4-8" } };
    vi.mocked(getModelLineup).mockReturnValueOnce(lineup);
    vi.mocked(getModelLineupUpdatedAt).mockReturnValueOnce("2026-11-21T00:00:00.000Z");
    const res = makeRes();
    await modelLineupController({} as Request, res);
    expect(res.json).toHaveBeenCalledWith({ success: true, data: { lineup, updatedAt: "2026-11-21T00:00:00.000Z" } });
  });
});

describe("requireAdminJson", () => {
  const makeAdminRes = () => ({ setHeader: vi.fn(), status: vi.fn().mockReturnThis(), json: vi.fn(), sendFile: vi.fn() }) as unknown as Response;

  it("returns a JSON 403 for a non-admin session", () => {
    const res = makeAdminRes();
    const next = vi.fn();
    requireAdminJson({ session: { authenticated: true } } as Request, res, next);
    expect(res.status).toHaveBeenCalledWith(403);
    expect(res.json).toHaveBeenCalledWith({ success: false, message: "Admin authorization required" });
    expect(res.sendFile).not.toHaveBeenCalled();
    expect(next).not.toHaveBeenCalled();
  });

  it("returns a JSON 403 when there is no session", () => {
    const res = makeAdminRes();
    const next = vi.fn();
    requireAdminJson({} as Request, res, next);
    expect(res.status).toHaveBeenCalledWith(403);
    expect(next).not.toHaveBeenCalled();
  });

  it("calls next for an admin session", () => {
    const res = makeAdminRes();
    const next = vi.fn();
    requireAdminJson({ session: { isAdmin: true } } as Request, res, next);
    expect(next).toHaveBeenCalledTimes(1);
    expect(res.status).not.toHaveBeenCalled();
  });
});

