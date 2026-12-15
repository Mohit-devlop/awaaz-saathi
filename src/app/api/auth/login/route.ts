import { NextRequest, NextResponse } from "next/server";
import { MAX_PASSWORD_LENGTH } from "@/lib/auth/password-policy";
import { burnDummyPasswordCheck } from "@/lib/auth/password";
import {
  checkLoginRateLimit,
  clearLoginFailures,
  extractClientIp,
  recordFailedLoginAttempt,
} from "@/lib/auth/rate-limit";
import {
  AUTH_NO_STORE_HEADERS,
  setSessionCookie,
  verifyPassword,
} from "@/lib/auth/session";
import { DatabaseServiceError, dbRepo } from "@/lib/db/database";

function formatRetryWait(seconds: number): string {
  if (seconds >= 60) {
    const mins = Math.ceil(seconds / 60);
    return `${mins} minute${mins === 1 ? "" : "s"}`;
  }
  return `${seconds} second${seconds === 1 ? "" : "s"}`;
}

export async function POST(req: NextRequest) {
  let body: {
    identifier?: string;
    username?: string;
    email?: string;
    password?: string;
  };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json(
      { error: "Invalid sign-in request payload." },
      { status: 400, headers: AUTH_NO_STORE_HEADERS }
    );
  }

  try {
    const identifier = (
      body.identifier ||
      body.username ||
      body.email ||
      ""
    )
      .trim()
      .toLowerCase()
      .replace(/^@/, "");
    const password = typeof body.password === "string" ? body.password : "";
    const clientIp = extractClientIp(req.headers);

    if (!identifier || !password) {
      return NextResponse.json(
        { error: "Username (or email) and password are required." },
        { status: 400, headers: AUTH_NO_STORE_HEADERS }
      );
    }

    if (identifier.length < 2 || identifier.length > 254) {
      return NextResponse.json(
        { error: "Please enter a valid username or email address." },
        { status: 400, headers: AUTH_NO_STORE_HEADERS }
      );
    }

    if (password.length > MAX_PASSWORD_LENGTH) {
      return NextResponse.json(
        { error: `Password cannot exceed ${MAX_PASSWORD_LENGTH} characters.` },
        { status: 400, headers: AUTH_NO_STORE_HEADERS }
      );
    }

    const rateDecision = checkLoginRateLimit(clientIp, identifier);
    if (!rateDecision.allowed) {
      return NextResponse.json(
        {
          error: `Too many failed sign-in attempts. Sign-in is temporarily locked for ${formatRetryWait(
            rateDecision.retryAfterSeconds
          )}.`,
          errorCode: "TOO_MANY_ATTEMPTS",
          retryAfterSeconds: rateDecision.retryAfterSeconds,
        },
        {
          status: 429,
          headers: {
            ...AUTH_NO_STORE_HEADERS,
            "Retry-After": String(rateDecision.retryAfterSeconds),
          },
        }
      );
    }

    const record = await dbRepo.getUserAuthByIdentifier(identifier);

    let passwordValid = false;
    if (!record || !record.passwordHash) {
      // Constant-time parity so missing accounts cannot be enumerated by latency
      burnDummyPasswordCheck(password);
    } else {
      passwordValid = verifyPassword(password, record.passwordHash);
    }

    if (!record || !passwordValid) {
      const failure = recordFailedLoginAttempt(clientIp, identifier);
      if (!failure.allowed) {
        return NextResponse.json(
          {
            error: `Too many failed sign-in attempts. For security, sign-in is locked for ${formatRetryWait(
              failure.retryAfterSeconds
            )}.`,
            errorCode: "TOO_MANY_ATTEMPTS",
            retryAfterSeconds: failure.retryAfterSeconds,
          },
          {
            status: 429,
            headers: {
              ...AUTH_NO_STORE_HEADERS,
              "Retry-After": String(failure.retryAfterSeconds),
            },
          }
        );
      }

      const attemptsHint =
        failure.remainingAttempts <= 2 && failure.remainingAttempts > 0
          ? ` (${failure.remainingAttempts} attempt${
              failure.remainingAttempts === 1 ? "" : "s"
            } left before temporary lock)`
          : "";

      return NextResponse.json(
        {
          error: `Invalid username or password.${attemptsHint}`,
          remainingAttempts: failure.remainingAttempts,
        },
        { status: 401, headers: AUTH_NO_STORE_HEADERS }
      );
    }

    clearLoginFailures(clientIp, identifier);
    await setSessionCookie(record.user.id);
    return NextResponse.json(
      { user: record.user },
      { headers: AUTH_NO_STORE_HEADERS }
    );
  } catch (err) {
    if (err instanceof DatabaseServiceError) {
      console.error(`Login DB error [${err.code}]:`, err.message);
      return NextResponse.json(
        { error: err.userMessage, errorCode: err.code },
        { status: err.statusCode, headers: AUTH_NO_STORE_HEADERS }
      );
    }
    console.error("Login error:", err instanceof Error ? err.message : err);
    return NextResponse.json(
      { error: "Sign in failed." },
      { status: 500, headers: AUTH_NO_STORE_HEADERS }
    );
  }
}
