import { NextRequest, NextResponse } from "next/server";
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
    console.error("Server STT error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Transcription failed." },
      { status: 500 }
    );
  }
}
