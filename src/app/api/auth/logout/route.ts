import { NextResponse } from "next/server";
import { AUTH_NO_STORE_HEADERS, clearSessionCookie } from "@/lib/auth/session";

export async function POST() {
  await clearSessionCookie();
  return NextResponse.json({ ok: true }, { headers: AUTH_NO_STORE_HEADERS });
}
