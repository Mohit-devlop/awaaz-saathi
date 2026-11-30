import { NextRequest, NextResponse } from "next/server";
import { hashPassword, setSessionCookie } from "@/lib/auth/session";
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
      { status: 400 }
    );
  }

  try {
    const name = body.name?.trim() || "";
    const email = body.email?.trim().toLowerCase() || "";
    const password = body.password || "";
    const category: UserCategory =
      body.category && ALLOWED_CATEGORIES.has(body.category)
        ? body.category
        : "citizen";
    const preferredLanguage: LanguageCode =
      body.preferredLanguage && ALLOWED_LANGUAGES.has(body.preferredLanguage)
        ? body.preferredLanguage
        : "auto";
    const location = body.location?.trim() || "Ahmedabad";

    if (name.length < 2) {
      return NextResponse.json(
        { error: "Please enter your name (at least 2 characters)." },
        { status: 400 }
      );
    }
    if (!EMAIL_REGEX.test(email)) {
      return NextResponse.json(
        { error: "Please enter a valid email address." },
        { status: 400 }
      );
    }
    if (password.trim().length < 6) {
      return NextResponse.json(
        { error: "Password must be at least 6 characters long." },
        { status: 400 }
      );
    }

    const existing = await dbRepo.getUserAuthByEmail(email);
    if (existing) {
      return NextResponse.json(
        { error: "An account with this email already exists. Please sign in." },
        { status: 409 }
      );
    }

    const user = await dbRepo.createUser({
      name,
      email,
      phone: body.phone?.trim() || null,
      passwordHash: hashPassword(password),
      isGuest: false,
      category,
      preferredLanguage,
      location,
    });

    await setSessionCookie(user.id);
    return NextResponse.json({ user }, { status: 201 });
  } catch (err) {
    if (err instanceof DatabaseServiceError) {
      console.error(`Register DB error [${err.code}]:`, err.message);
      return NextResponse.json(
        { error: err.userMessage, errorCode: err.code },
        { status: err.statusCode }
      );
    }
    console.error("Register error:", err instanceof Error ? err.message : err);
    return NextResponse.json(
      { error: "Registration failed due to a server error. Please try again." },
      { status: 500 }
    );
  }
}
