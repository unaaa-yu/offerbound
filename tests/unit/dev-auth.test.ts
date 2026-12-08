import { describe, expect, it } from "vitest";

import { isAllowedEmail, safeNextPath } from "@/server/auth/allowlist";
import { devProfileId, signDevSession, verifyDevSession } from "@/server/auth/dev";

const SECRET = "s".repeat(32);
const NOW = Date.parse("2026-12-08T12:00:00Z");

describe("dev session cookie", () => {
  it("round-trips a signed email", () => {
    const token = signDevSession("Me@Example.com", SECRET, NOW);
    expect(verifyDevSession(token, SECRET, NOW)).toBe("me@example.com");
  });

  it("rejects a tampered payload, wrong secret, garbage and expiry", () => {
    const token = signDevSession("me@example.com", SECRET, NOW);
    const [, mac] = token.split(".");
    const forged = `${Buffer.from(JSON.stringify({ email: "evil@x.co", exp: NOW + 1e9 })).toString("base64url")}.${mac}`;
    expect(verifyDevSession(forged, SECRET, NOW)).toBeNull();
    expect(verifyDevSession(token, "t".repeat(32), NOW)).toBeNull();
    expect(verifyDevSession("garbage", SECRET, NOW)).toBeNull();
    expect(verifyDevSession(undefined, SECRET, NOW)).toBeNull();
    expect(verifyDevSession(token, SECRET, NOW + 31 * 86_400_000)).toBeNull();
  });

  it("derives a stable, case-insensitive profile id", () => {
    expect(devProfileId("Me@Example.com")).toBe(devProfileId("me@example.com"));
    expect(devProfileId("a@x.co")).not.toBe(devProfileId("b@x.co"));
    expect(devProfileId("a@x.co")).toMatch(/^[0-9a-f-]{36}$/);
  });
});

describe("allowlist", () => {
  it("matches case-insensitively and rejects others", () => {
    expect(isAllowedEmail(" ME@example.com ", ["me@example.com"])).toBe(true);
    expect(isAllowedEmail("other@example.com", ["me@example.com"])).toBe(false);
    expect(isAllowedEmail(null, ["me@example.com"])).toBe(false);
  });

  it("only allows same-origin relative next paths", () => {
    expect(safeNextPath("/lists?x=1")).toBe("/lists?x=1");
    expect(safeNextPath("//evil.com")).toBe("/today");
    expect(safeNextPath("/\\evil.com")).toBe("/today");
    expect(safeNextPath("https://evil.com")).toBe("/today");
    expect(safeNextPath(null)).toBe("/today");
  });
});
