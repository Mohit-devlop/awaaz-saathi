import { NextRequest, NextResponse } from "next/server";
import { setSessionCookie, verifyPassword } from "@/lib/auth/session";
import { dbRepo } from "@/lib/db/database";

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as { email?: string; password?: string };
    const email = body.email?.trim().toLowerCase() || "";
    const password = body.password || "";

    if (!email || !password) {
      return NextResponse.json(
        { error: "Email and password are required." },
        { status: 400 }
      );
    }

    const record = dbRepo.getUserAuthByEmail(email);
    if (!record || !record.passwordHash || !verifyPassword(password, record.passwordHash)) {
      return NextResponse.json(
        { error: "Invalid email or password." },
        { status: 401 }
      );
    }

    await setSessionCookie(record.user.id);
    return NextResponse.json({ user: record.user });
  } catch (err) {
    console.error("Login error:", err);
    return NextResponse.json({ error: "Sign in failed." }, { status: 500 });
  }
}
