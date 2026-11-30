import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { dbRepo } from "@/lib/db/database";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Not authenticated." }, { status: 401 });
  }
  const reminders = await dbRepo.listReminders(user.id);
  return NextResponse.json({ reminders });
}

export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Not authenticated." }, { status: 401 });
  }

  const body = (await req.json()) as {
    title?: string;
    kind?: "reminder" | "task";
    dueAt?: string | null;
    messageId?: string;
  };

  const title = body.title?.trim() || "";
  if (!title) {
    return NextResponse.json({ error: "Reminder title is required." }, { status: 400 });
  }

  const kind = body.kind ?? "reminder";
  if (kind !== "reminder" && kind !== "task") {
    return NextResponse.json({ error: "Invalid reminder kind." }, { status: 400 });
  }

  const reminder = await dbRepo.createReminder(user.id, {
    title,
    kind,
    dueAt: body.dueAt ?? null,
  });

  if (body.messageId) {
    await dbRepo.markMessageActionConfirmed(user.id, body.messageId);
  }

  return NextResponse.json({ reminder }, { status: 201 });
}

export async function PATCH(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Not authenticated." }, { status: 401 });
  }

  const body = (await req.json()) as { id?: string; completed?: boolean };
  if (!body.id || typeof body.completed !== "boolean") {
    return NextResponse.json({ error: "id and completed boolean are required." }, { status: 400 });
  }

  await dbRepo.toggleReminder(user.id, body.id, body.completed);
  return NextResponse.json({ ok: true });
}

export async function DELETE(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Not authenticated." }, { status: 401 });
  }

  const id = req.nextUrl.searchParams.get("id");
  if (!id) {
    return NextResponse.json({ error: "Reminder id required." }, { status: 400 });
  }

  await dbRepo.deleteReminder(user.id, id);
  return NextResponse.json({ ok: true });
}
