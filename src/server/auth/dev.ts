import { createHmac, timingSafeEqual } from "node:crypto";
import { v5 as uuidv5 } from "uuid";

export const DEV_SESSION_COOKIE = "ob_dev_session";
const PROFILE_NAMESPACE = "6f1c1a4e-8a52-4f53-9d8e-2b5f3c9a7e10";
const MAX_AGE_SECONDS = 60 * 60 * 24 * 30;

export function devProfileId(email: string): string {
  return uuidv5(email.trim().toLowerCase(), PROFILE_NAMESPACE);
}

function sign(payload: string, secret: string): string {
  return createHmac("sha256", secret).update(payload).digest("base64url");
}

export function signDevSession(email: string, secret: string, nowMs: number): string {
  const payload = Buffer.from(
    JSON.stringify({ email: email.trim().toLowerCase(), exp: nowMs + MAX_AGE_SECONDS * 1000 }),
  ).toString("base64url");
  return `${payload}.${sign(payload, secret)}`;
}

export function verifyDevSession(
  token: string | undefined,
  secret: string,
  nowMs: number,
): string | null {
  if (!token) return null;
  const [payload, mac] = token.split(".");
  if (!payload || !mac) return null;
  const expected = Buffer.from(sign(payload, secret));
  const given = Buffer.from(mac);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  try {
    const { email, exp } = JSON.parse(Buffer.from(payload, "base64url").toString()) as {
      email?: unknown;
      exp?: unknown;
    };
    if (typeof email !== "string" || typeof exp !== "number" || exp < nowMs) return null;
    return email;
  } catch {
    return null;
  }
}

export const devCookieOptions = (secure: boolean) => ({
  httpOnly: true,
  sameSite: "lax" as const,
  secure,
  path: "/",
  maxAge: MAX_AGE_SECONDS,
});
