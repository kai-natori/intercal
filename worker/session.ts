import { hmacSign, hmacVerify, randomId } from "./crypto";
import { createSession, sessionValid } from "./db";
import type { Env } from "./env";

const COOKIE = "intercal_session";

export function parseCookies(header: string | null): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(";")) {
    const [rawKey, ...rest] = part.trim().split("=");
    if (!rawKey) continue;
    out[rawKey] = decodeURIComponent(rest.join("="));
  }
  return out;
}

export async function readSessionId(request: Request, env: Env): Promise<string | null> {
  if (!env.SESSION_SECRET) return null;
  const cookies = parseCookies(request.headers.get("Cookie"));
  const raw = cookies[COOKIE];
  if (!raw) return null;
  const [id, sig] = raw.split(".");
  if (!id || !sig) return null;
  const ok = await hmacVerify(id, sig, env.SESSION_SECRET);
  if (!ok) return null;
  const valid = await sessionValid(env.DB, id);
  return valid ? id : null;
}

export async function ensureSession(
  request: Request,
  env: Env,
): Promise<{ sessionId: string; setCookie: string | null }> {
  if (!env.SESSION_SECRET) {
    throw new Error("SESSION_SECRET is not set");
  }
  const existing = await readSessionId(request, env);
  if (existing) return { sessionId: existing, setCookie: null };
  const sessionId = randomId();
  await createSession(env.DB, sessionId);
  const sig = await hmacSign(sessionId, env.SESSION_SECRET);
  const secure = new URL(request.url).protocol === "https:" ? "; Secure" : "";
  const setCookie = `${COOKIE}=${sessionId}.${sig}; Path=/; HttpOnly; SameSite=Lax; Max-Age=2592000${secure}`;
  return { sessionId, setCookie };
}

export function clearSessionCookie(request: Request): string {
  const secure = new URL(request.url).protocol === "https:" ? "; Secure" : "";
  return `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure}`;
}

export function cookieHeader(name: string, value: string, request: Request, maxAge: number): string {
  const secure = new URL(request.url).protocol === "https:" ? "; Secure" : "";
  return `${name}=${encodeURIComponent(value)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`;
}
