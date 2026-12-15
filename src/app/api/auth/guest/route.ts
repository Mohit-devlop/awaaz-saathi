import { NextRequest, NextResponse } from "next/server";
import { checkAuthIpBurst, extractClientIp } from "@/lib/auth/rate-limit";
import { AUTH_NO_STORE_HEADERS, setSessionCookie } from "@/lib/auth/session";
import { DatabaseServiceError, dbRepo } from "@/lib/db/database";
import { LanguageCode, UserCategory } from "@/types";

export async function POST(req: NextRequest) {
  try {
    const clientIp = extractClientIp(req.headers);
    const burst = checkAuthIpBurst(clientIp);
    if (!burst.allowed) {
      return NextResponse.json(
        {
          error: "Too many session requests. Please wait a few minutes and try again.",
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

    const body = (await req.json().catch(() => ({}))) as {
      name?: string;
      category?: UserCategory;
      preferredLanguage?: LanguageCode;
      location?: string;
    };

    const user = await dbRepo.createUser({
      name: body.name?.trim() || "Guest Saathi",
      isGuest: true,
      category: body.category ?? "citizen",
      preferredLanguage: body.preferredLanguage ?? "auto",
      location: body.location?.trim() || "Ahmedabad",
    });

    await setSessionCookie(user.id);
    return NextResponse.json(
      { user },
      { status: 201, headers: AUTH_NO_STORE_HEADERS }
    );
  } catch (err) {
    if (err instanceof DatabaseServiceError) {
      console.error(`Guest session DB error [${err.code}]:`, err.message);
      return NextResponse.json(
        { error: err.userMessage, errorCode: err.code },
        { status: err.statusCode, headers: AUTH_NO_STORE_HEADERS }
      );
    }
    console.error("Guest session error:", err instanceof Error ? err.message : err);
    return NextResponse.json(
      { error: "Could not start guest session." },
      { status: 500, headers: AUTH_NO_STORE_HEADERS }
    );
  }
}
