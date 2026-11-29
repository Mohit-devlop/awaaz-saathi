import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { dbRepo } from "@/lib/db/database";

export async function GET(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Not authenticated." }, { status: 401 });
  }

  const conversationId = req.nextUrl.searchParams.get("id");
  if (conversationId) {
    const owner = dbRepo.getConversationOwner(conversationId);
    if (!owner || owner !== user.id) {
      return NextResponse.json({ error: "Conversation not found." }, { status: 404 });
    }
    const messages = dbRepo.getMessages(conversationId);
    return NextResponse.json({ messages });
  }

  const conversations = dbRepo.listConversations(user.id);
  return NextResponse.json({ conversations });
}

export async function PATCH(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Not authenticated." }, { status: 401 });
  }
  const body = (await req.json()) as { messageId?: string };
  if (!body.messageId) {
    return NextResponse.json({ error: "messageId required." }, { status: 400 });
  }
  dbRepo.markMessageActionConfirmed(user.id, body.messageId);
  return NextResponse.json({ ok: true });
}

export async function DELETE(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Not authenticated." }, { status: 401 });
  }

  const conversationId = req.nextUrl.searchParams.get("id");
  if (conversationId) {
    dbRepo.deleteConversation(user.id, conversationId);
  } else {
    dbRepo.clearConversations(user.id);
  }

  return NextResponse.json({ ok: true });
}
