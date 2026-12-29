import type { Env } from "./env";

export type AccessIdentity = {
  email: string;
  verified: boolean;
};

function deploymentMode(env: Env): "hosted" | "selfhost" {
  return env.DEPLOYMENT_MODE === "hosted" ? "hosted" : "selfhost";
}

export function isSelfHost(env: Env): boolean {
  return deploymentMode(env) === "selfhost";
}

export function accessConfigured(env: Env): boolean {
  return Boolean(env.CF_ACCESS_TEAM_DOMAIN?.trim() && env.CF_ACCESS_AUD?.trim());
}

function teamDomain(env: Env): string | null {
  const raw = env.CF_ACCESS_TEAM_DOMAIN?.trim().toLowerCase() ?? "";
  if (!raw) return null;
  if (!/^[a-z0-9.-]+\.cloudflareaccess\.com$/.test(raw)) return null;
  return raw;
}

function decodeJwtPart(part: string): Record<string, unknown> {
  const padded = part.replaceAll("-", "+").replaceAll("_", "/") + "===".slice((part.length + 3) % 4);
  return JSON.parse(atob(padded)) as Record<string, unknown>;
}

async function verifyJwt(token: string, env: Env): Promise<string | null> {
  const domain = teamDomain(env);
  const audience = env.CF_ACCESS_AUD?.trim();
  if (!domain || !audience) return null;
  const [headerPart, payloadPart, signaturePart] = token.split(".");
  if (!headerPart || !payloadPart || !signaturePart) return null;
  const header = decodeJwtPart(headerPart) as { kid?: string; alg?: string };
  const payload = decodeJwtPart(payloadPart) as { aud?: string | string[]; email?: string; exp?: number };
  if (header.alg !== "RS256" || !header.kid) return null;
  const aud = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
  if (!aud.includes(audience)) return null;
  if (!payload.exp || payload.exp * 1000 < Date.now()) return null;
  const certsResponse = await fetch(`https://${domain}/cdn-cgi/access/certs`);
  if (!certsResponse.ok) return null;
  const certs = (await certsResponse.json()) as { keys?: Array<JsonWebKey & { kid?: string }> };
  const jwk = certs.keys?.find((key) => key.kid === header.kid);
  if (!jwk) return null;
  const key = await crypto.subtle.importKey("jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
  const signature = Uint8Array.from(atob(signaturePart.replaceAll("-", "+").replaceAll("_", "/") + "===".slice((signaturePart.length + 3) % 4)), (c) => c.charCodeAt(0));
  const data = new TextEncoder().encode(`${headerPart}.${payloadPart}`);
  const ok = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, signature, data);
  if (!ok) return null;
  return typeof payload.email === "string" ? payload.email : null;
}

export async function readAccessIdentity(request: Request, env: Env): Promise<AccessIdentity | null> {
  if (!isSelfHost(env)) return null;
  const emailHeader = request.headers.get("Cf-Access-Authenticated-User-Email")?.trim() ?? "";
  const jwt = request.headers.get("Cf-Access-Jwt-Assertion")?.trim() ?? "";
  if (accessConfigured(env)) {
    if (!jwt) return null;
    const email = await verifyJwt(jwt, env);
    if (!email) return null;
    return { email, verified: true };
  }
  if (!emailHeader) return null;
  return { email: emailHeader, verified: false };
}

export function accessSessionId(email: string): string {
  return `access:${email.toLowerCase()}`;
}
