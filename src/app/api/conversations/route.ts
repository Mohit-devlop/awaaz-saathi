import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { DatabaseServiceError, dbRepo } from "@/lib/db/database";

export async function GET(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Not authenticated." }, { status: 401 });
  }

  try {
    const conversationId = req.nextUrl.searchParams.get("id");
    if (conversationId) {
      const owner = await dbRepo.getConversationOwner(conversationId);
      if (!owner || owner !== user.id) {
        return NextResponse.json(
          { error: "Conversation not found." },
          { status: 404 }
        );
      }
      const messages = await dbRepo.getMessages(conversationId);
      return NextResponse.json({ messages });
    }

    const conversations = await dbRepo.listConversations(user.id);
    return NextResponse.json({ conversations });
  } catch (err) {
    if (err instanceof DatabaseServiceError) {
      return NextResponse.json(
        { error: err.userMessage, errorCode: err.code },
        { status: err.statusCode }
      );
    }
    return NextResponse.json(
      { error: "Failed to load conversations." },
      { status: 500 }
    );
  }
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
  await dbRepo.markMessageActionConfirmed(user.id, body.messageId);
  return NextResponse.json({ ok: true });
}

export async function DELETE(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Not authenticated." }, { status: 401 });
  }

  const conversationId = req.nextUrl.searchParams.get("id");
  if (conversationId) {
    await dbRepo.deleteConversation(user.id, conversationId);
  } else {
    await dbRepo.clearConversations(user.id);
  }

  return NextResponse.json({ ok: true });
}
