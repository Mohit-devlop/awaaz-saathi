import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { dbRepo } from "@/lib/db/database";
import { LanguageCode, NoiseEnvironment, UserCategory } from "@/types";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ user: null });
  }
  return NextResponse.json({ user });
}

export async function PATCH(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Not authenticated." }, { status: 401 });
  }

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

  const updated = dbRepo.updateUserProfile(user.id, body);
  return NextResponse.json({ user: updated });
}
