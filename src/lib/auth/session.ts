import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { cookies } from "next/headers";
import { dbRepo } from "@/lib/db/database";
import { UserProfile } from "@/types";
export { hashPassword, verifyPassword } from "@/lib/auth/password";

const SESSION_COOKIE = "awaaz_saathi_session";
const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 30; // 30 days persistent login like ChatGPT

export const AUTH_NO_STORE_HEADERS = {
  "Cache-Control": "no-store, no-cache, must-revalidate, private",
  Pragma: "no-cache",
} as const;

let cachedSecret: string | null = null;

function getAuthSecret(): string {
  if (cachedSecret) return cachedSecret;

  const envSecret = process.env.AUTH_SECRET?.trim();
  const isPlaceholder =
    !envSecret ||
    envSecret.toLowerCase().includes("replace-with") ||
    envSecret.toLowerCase().includes("your_");

  if (!isPlaceholder && envSecret.length >= 16) {
    cachedSecret = envSecret;
    return cachedSecret;
  }

  // Persist a local generated secret in ./data/.auth-secret for local `next start`
  const dataDir = path.join(process.cwd(), "data");
  const secretFile = path.join(dataDir, ".auth-secret");
  try {
    if (fs.existsSync(secretFile)) {
      const existing = fs.readFileSync(secretFile, "utf8").trim();
      if (existing.length >= 32) {
        cachedSecret = existing;
        return cachedSecret;
      }
    }
    if (!fs.existsSync(dataDir)) {
      fs.mkdirSync(dataDir, { recursive: true });
    }
    const generated = crypto.randomBytes(32).toString("hex");
    fs.writeFileSync(secretFile, generated, { mode: 0o600 });
    cachedSecret = generated;
    return cachedSecret;
  } catch {
    if (process.env.VERCEL || process.env.NODE_ENV === "production") {
      console.warn(
        "[Auth] AUTH_SECRET environment variable is not set; configure a 32+ character AUTH_SECRET in Vercel."
      );
    }
    // Derive a non-literal server-scoped key when running in read-only serverless fs without AUTH_SECRET
    const serverMaterial =
      process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
      process.env.DATABASE_URL?.trim();
    if (serverMaterial) {
      cachedSecret = crypto
        .createHmac("sha256", "awaaz-saathi-session-v2")
        .update(serverMaterial)
        .digest("hex");
      return cachedSecret;
    }
    cachedSecret = crypto.randomBytes(32).toString("hex");
    return cachedSecret;
  }
}

interface SessionPayload {
  uid: string;
  iat?: number;
  exp: number;
  jti?: string;
}

export function signSessionToken(userId: string): string {
  const now = Math.floor(Date.now() / 1000);
  const payload: SessionPayload = {
    uid: userId,
    iat: now,
    exp: now + SESSION_MAX_AGE_SECONDS,
    jti: crypto.randomBytes(16).toString("hex"),
  };
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = crypto
    .createHmac("sha256", getAuthSecret())
    .update(encoded)
    .digest("base64url");
  return `${encoded}.${sig}`;
}

export function verifySessionToken(token: string): SessionPayload | null {
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;

  const expectedSig = crypto
    .createHmac("sha256", getAuthSecret())
    .update(encoded)
    .digest("base64url");

  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as SessionPayload;
    const now = Math.floor(Date.now() / 1000);
    if (typeof parsed.uid !== "string" || !parsed.uid || typeof parsed.exp !== "number") {
      return null;
    }
    if (parsed.exp < now) return null;
    if (typeof parsed.iat === "number" && parsed.iat > now + 60) return null;
    return parsed;
  } catch {
    return null;
  }
}

export async function setSessionCookie(userId: string): Promise<void> {
  const cookieStore = await cookies();
  const token = signSessionToken(userId);
  cookieStore.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.COOKIE_SECURE === "true" || Boolean(process.env.VERCEL),
    path: "/",
    maxAge: SESSION_MAX_AGE_SECONDS,
  });
}

export async function clearSessionCookie(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.delete(SESSION_COOKIE);
}

export async function getCurrentUser(): Promise<UserProfile | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const payload = verifySessionToken(token);
  if (!payload) return null;
  try {
    return await dbRepo.getUserById(payload.uid);
  } catch (err) {
    console.error("Failed to load session user:", err instanceof Error ? err.message : err);
    return null;
  }
}
