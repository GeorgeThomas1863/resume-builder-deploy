import type { Request, Response } from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../src/server/model-lineup.ts", () => ({ updateModelLineup: vi.fn(), getModelLineup: vi.fn(), getModelLineupUpdatedAt: vi.fn() }));

import { requireAdminJson } from "../../src/server/auth.ts";
import { modelLineupController, updateModelsController } from "../../src/server/model-control.ts";
import { getModelLineup, getModelLineupUpdatedAt, updateModelLineup } from "../../src/server/model-lineup.ts";

const makeRes = () => ({ status: vi.fn().mockReturnThis(), json: vi.fn() }) as unknown as Response;

describe("updateModelsController", () => {
  beforeEach(() => vi.clearAllMocks());

  it("returns 200 json on success", async () => {
    const result = { success: true, message: "All models already newest", data: { errors: [] } };
    vi.mocked(updateModelLineup).mockResolvedValueOnce(result);
    const res = makeRes();
    await updateModelsController({} as Request, res);
    expect(res.json).toHaveBeenCalledWith(result);
    expect(res.status).not.toHaveBeenCalled();
  });

  it("maps code 409 to HTTP 409", async () => {
    const result = { success: false, code: 409, message: "busy" };
    vi.mocked(updateModelLineup).mockResolvedValueOnce(result);
    const res = makeRes();
    await updateModelsController({} as Request, res);
    expect(res.status).toHaveBeenCalledWith(409);
    expect(res.json).toHaveBeenCalledWith(result);
  });

  it("maps a plain failure to 500 and both providers failing to 502", async () => {
    vi.mocked(updateModelLineup).mockResolvedValueOnce({ success: false, message: "nope" });
    const res = makeRes();
    await updateModelsController({} as Request, res);
    expect(res.status).toHaveBeenCalledWith(500);

    vi.mocked(updateModelLineup).mockResolvedValueOnce({ success: false, message: "both", data: { errors: [{ provider: "openai", message: "a" }, { provider: "anthropic", message: "b" }] } });
    const res2 = makeRes();
    await updateModelsController({} as Request, res2);
    expect(res2.status).toHaveBeenCalledWith(502);
  });

  it("returns 500 when the operation throws", async () => {
    vi.mocked(updateModelLineup).mockRejectedValueOnce(new Error("boom"));
    const res = makeRes();
    await updateModelsController({} as Request, res);
    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledWith({ success: false, message: "boom" });
  });
});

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

