import { NextRequest, NextResponse } from "next/server";
import { setSessionCookie, verifyPassword } from "@/lib/auth/session";
import { DatabaseServiceError, dbRepo } from "@/lib/db/database";

export async function POST(req: NextRequest) {
  let body: { email?: string; password?: string };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json(
      { error: "Invalid sign-in request payload." },
      { status: 400 }
    );
  }

  try {
    const email = body.email?.trim().toLowerCase() || "";
    const password = body.password || "";

    if (!email || !password) {
      return NextResponse.json(
        { error: "Email and password are required." },
        { status: 400 }
      );
    }

    const record = await dbRepo.getUserAuthByEmail(email);
    if (
      !record ||
      !record.passwordHash ||
      !verifyPassword(password, record.passwordHash)
    ) {
      return NextResponse.json(
        { error: "Invalid email or password." },
        { status: 401 }
      );
    }

    await setSessionCookie(record.user.id);
    return NextResponse.json({ user: record.user });
  } catch (err) {
    if (err instanceof DatabaseServiceError) {
      console.error(`Login DB error [${err.code}]:`, err.message);
      return NextResponse.json(
        { error: err.userMessage, errorCode: err.code },
        { status: err.statusCode }
      );
    }
    console.error("Login error:", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "Sign in failed." }, { status: 500 });
  }
}
