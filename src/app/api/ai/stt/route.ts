import { NextRequest, NextResponse } from "next/server";
import { classifyGeminiError, GeminiServiceError } from "@/lib/ai/gemini-client";
import { getServerSTTStatus, transcribeAudioWithServerSTT } from "@/lib/ai/stt-provider";
import { getCurrentUser } from "@/lib/auth/session";

export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Not authenticated." }, { status: 401 });
  }

  const status = getServerSTTStatus();
  if (!status.configured) {
    return NextResponse.json(
      {
        configured: false,
        error:
          "Server-side STT (Whisper) is not configured. Use Browser Web Speech API or add OPENAI_API_KEY / STT_API_KEY in .env.local.",
      },
      { status: 503 }
    );
  }

  try {
    const formData = await req.formData();
    const audioFile = formData.get("audio");
    const language = formData.get("language");

    if (!(audioFile instanceof Blob)) {
      return NextResponse.json({ error: "Audio file is required." }, { status: 400 });
    }

    const result = await transcribeAudioWithServerSTT(
      audioFile,
      typeof language === "string" ? language : undefined
    );
    return NextResponse.json({ configured: true, ...result });
  } catch (err) {
    if (err instanceof GeminiServiceError) {
      return NextResponse.json(
        { error: err.userFriendlyMessage, errorCode: err.code },
        { status: err.statusCode }
      );
    }
    const classified = classifyGeminiError(err);
    console.error("Server STT error:", classified.message);
    return NextResponse.json(
      { error: classified.userFriendlyMessage, errorCode: classified.code },
      { status: classified.statusCode }
    );
  }
}
