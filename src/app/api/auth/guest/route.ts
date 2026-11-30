import { NextRequest, NextResponse } from "next/server";
import { setSessionCookie } from "@/lib/auth/session";
import { DatabaseServiceError, dbRepo } from "@/lib/db/database";
import { LanguageCode, UserCategory } from "@/types";

export async function POST(req: NextRequest) {
  try {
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
    return NextResponse.json({ user }, { status: 201 });
  } catch (err) {
    if (err instanceof DatabaseServiceError) {
      console.error(`Guest session DB error [${err.code}]:`, err.message);
      return NextResponse.json(
        { error: err.userMessage, errorCode: err.code },
        { status: err.statusCode }
      );
    }
    console.error("Guest session error:", err instanceof Error ? err.message : err);
    return NextResponse.json(
      { error: "Could not start guest session." },
      { status: 500 }
    );
  }
}
