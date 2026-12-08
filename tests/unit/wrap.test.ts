import { describe, expect, it, vi } from "vitest";
import { z } from "zod";

import { AppError } from "@/lib/result";
import { makeAction } from "@/server/actions/_wrap";

const user = { id: "u1", email: "me@example.com", timezone: "UTC" };
const schema = z.object({ name: z.string().min(1) });

describe("action wrapper", () => {
  it("returns data on success and passes the user", async () => {
    const act = makeAction(async () => user)(schema, async (input, u) => `${input.name}:${u.id}`);
    expect(await act({ name: "x" })).toEqual({ ok: true, data: "x:u1" });
  });

  it("returns UNAUTHORIZED without calling the handler", async () => {
    const fn = vi.fn();
    const act = makeAction(async () => null)(schema, fn);
    const res = await act({ name: "x" });
    expect(res).toMatchObject({ ok: false, error: { code: "UNAUTHORIZED" } });
    expect(fn).not.toHaveBeenCalled();
  });

  it("returns VALIDATION with field errors", async () => {
    const fn = vi.fn();
    const act = makeAction(async () => user)(schema, fn);
    const res = await act({ name: "" });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error.code).toBe("VALIDATION");
      expect(res.error.fieldErrors?.name?.length).toBeGreaterThan(0);
    }
    expect(fn).not.toHaveBeenCalled();
  });

  it("maps AppError to its code", async () => {
    const act = makeAction(async () => user)(schema, async () => {
      throw new AppError("NOT_FOUND", "List not found");
    });
    expect(await act({ name: "x" })).toEqual({
      ok: false,
      error: { code: "NOT_FOUND", message: "List not found" },
    });
  });

  it("hides unexpected errors behind INTERNAL", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const act = makeAction(async () => user)(schema, async () => {
      throw new Error("db password is hunter2");
    });
    const res = await act({ name: "x" });
    expect(res).toMatchObject({ ok: false, error: { code: "INTERNAL" } });
    expect(JSON.stringify(res)).not.toContain("hunter2");
    spy.mockRestore();
  });

  it("rethrows Next.js redirects", async () => {
    const { redirect } = await import("next/navigation");
    const act = makeAction(async () => user)(schema, async () => redirect("/login"));
    await expect(act({ name: "x" })).rejects.toThrow(/NEXT_REDIRECT/);
  });
});
