import { NextRequest, NextResponse } from "next/server";
import { AUTH_NO_STORE_HEADERS, getCurrentUser } from "@/lib/auth/session";
import { DatabaseServiceError, dbRepo } from "@/lib/db/database";
import { LanguageCode, NoiseEnvironment, UserCategory } from "@/types";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ user: null }, { headers: AUTH_NO_STORE_HEADERS });
  }
  return NextResponse.json({ user }, { headers: AUTH_NO_STORE_HEADERS });
}

export async function PATCH(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json(
      { error: "Not authenticated." },
      { status: 401, headers: AUTH_NO_STORE_HEADERS }
    );
  }

  try {
    const body = (await req.json()) as Partial<{
      name: string;
      category: UserCategory;
      preferredLanguage: LanguageCode;
      location: string;
      largeText: boolean;
      autoSpeak: boolean;
      continuousListening: boolean;
      noiseEnvironment: NoiseEnvironment;
    }>;

    const updated = await dbRepo.updateUserProfile(user.id, body);
    return NextResponse.json({ user: updated }, { headers: AUTH_NO_STORE_HEADERS });
  } catch (err) {
    if (err instanceof DatabaseServiceError) {
      return NextResponse.json(
        { error: err.userMessage, errorCode: err.code },
        { status: err.statusCode, headers: AUTH_NO_STORE_HEADERS }
      );
    }
    return NextResponse.json(
      { error: "Could not update profile." },
      { status: 500, headers: AUTH_NO_STORE_HEADERS }
    );
  }
}
