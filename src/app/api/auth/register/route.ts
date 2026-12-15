import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { sendRegistrationCredentialsEmail } from "@/lib/auth/mailer";
import { validatePasswordStrength } from "@/lib/auth/password-policy";
import { checkAuthIpBurst, extractClientIp } from "@/lib/auth/rate-limit";
import { AUTH_NO_STORE_HEADERS, hashPassword } from "@/lib/auth/session";
import { SUPPORTED_LANGUAGES } from "@/lib/constants/languages";
import { DatabaseServiceError, dbRepo } from "@/lib/db/database";
import { LanguageCode, UserCategory } from "@/types";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ALLOWED_CATEGORIES = new Set<UserCategory>([
  "farmer",
  "shopkeeper",
  "senior",
  "citizen",
]);
const ALLOWED_LANGUAGES = new Set<LanguageCode>(
  SUPPORTED_LANGUAGES.map((l) => l.code)
);

function buildBaseUsername(name: string, email: string): string {
  const fromName = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  const fromEmail = (email.split("@")[0] || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  const base = (fromName.length >= 3 ? fromName : fromEmail) || "saathi_user";
  return base.slice(0, 18);
}

async function generateUniqueUsername(name: string, email: string): Promise<string> {
  const base = buildBaseUsername(name, email);
  for (let attempt = 0; attempt < 6; attempt++) {
    const suffix = attempt === 0 ? "" : `_${crypto.randomInt(100, 999)}`;
    const candidate = `${base}${suffix}`;
    const taken = await dbRepo.getUserAuthByIdentifier(candidate);
    if (!taken) return candidate;
  }
  return `${base.slice(0, 14)}_${crypto.randomBytes(2).toString("hex")}`;
}

export async function POST(req: NextRequest) {
  let body: {
    name?: string;
    email?: string;
    phone?: string;
    password?: string;
    category?: UserCategory;
    preferredLanguage?: LanguageCode;
    location?: string;
  };

  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json(
      { error: "Invalid registration request payload." },
      { status: 400, headers: AUTH_NO_STORE_HEADERS }
    );
  }

  try {
    const clientIp = extractClientIp(req.headers);
    const burst = checkAuthIpBurst(clientIp);
    if (!burst.allowed) {
      return NextResponse.json(
        {
          error: "Too many authentication requests. Please wait a few minutes and try again.",
          errorCode: "TOO_MANY_ATTEMPTS",
          retryAfterSeconds: burst.retryAfterSeconds,
        },
        {
          status: 429,
          headers: {
            ...AUTH_NO_STORE_HEADERS,
            "Retry-After": String(burst.retryAfterSeconds),
          },
        }
      );
    }

    const name = body.name?.trim() || "";
    const email = body.email?.trim().toLowerCase() || "";
    const password = typeof body.password === "string" ? body.password : "";
    const category: UserCategory =
      body.category && ALLOWED_CATEGORIES.has(body.category)
        ? body.category
        : "citizen";
    const preferredLanguage: LanguageCode =
      body.preferredLanguage && ALLOWED_LANGUAGES.has(body.preferredLanguage)
        ? body.preferredLanguage
        : "auto";
    const location = body.location?.trim() || "Ahmedabad";

    if (name.length < 2 || name.length > 80) {
      return NextResponse.json(
        { error: "Please enter your name (2 to 80 characters)." },
        { status: 400, headers: AUTH_NO_STORE_HEADERS }
      );
    }
    if (email.length > 254 || !EMAIL_REGEX.test(email)) {
      return NextResponse.json(
        { error: "Please enter a valid email address." },
        { status: 400, headers: AUTH_NO_STORE_HEADERS }
      );
    }

    const passwordCheck = validatePasswordStrength(password, { email, name });
    if (!passwordCheck.valid) {
      return NextResponse.json(
        {
          error:
            passwordCheck.errors[0] ||
            "Please choose a stronger password (min 8 chars, uppercase, lowercase, number or symbol).",
          passwordErrors: passwordCheck.errors,
        },
        { status: 400, headers: AUTH_NO_STORE_HEADERS }
      );
    }

    const existing = await dbRepo.getUserAuthByEmail(email);
    if (existing) {
      return NextResponse.json(
        { error: "An account with this email already exists. Please sign in." },
        { status: 409, headers: AUTH_NO_STORE_HEADERS }
      );
    }

    const username = await generateUniqueUsername(name, email);

    await dbRepo.createUser({
      name,
      username,
      email,
      phone: body.phone?.trim() || null,
      passwordHash: hashPassword(password),
      isGuest: false,
      category,
      preferredLanguage,
      location,
    });

    const origin =
      req.headers.get("origin") ||
      (req.headers.get("host") ? `https://${req.headers.get("host")}` : "https://awaaz-saathi.vercel.app");

    const emailDelivery = await sendRegistrationCredentialsEmail({
      toEmail: email,
      name,
      username,
      password,
      loginUrl: origin,
    });

    // Intentionally do NOT setSessionCookie here: newly registered user must log in with username + password
    return NextResponse.json(
      {
        requiresLogin: true,
        username,
        email,
        emailDelivery,
      },
      { status: 201, headers: AUTH_NO_STORE_HEADERS }
    );
  } catch (err) {
    if (err instanceof DatabaseServiceError) {
      console.error(`Register DB error [${err.code}]:`, err.message);
      return NextResponse.json(
        { error: err.userMessage, errorCode: err.code },
        { status: err.statusCode, headers: AUTH_NO_STORE_HEADERS }
      );
    }
    console.error("Register error:", err instanceof Error ? err.message : err);
    return NextResponse.json(
      { error: "Registration failed due to a server error. Please try again." },
      { status: 500, headers: AUTH_NO_STORE_HEADERS }
    );
  }
}
