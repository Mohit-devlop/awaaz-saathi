import { NextRequest, NextResponse } from "next/server";
import { getServerTTSStatus, synthesizeSpeechOnServer } from "@/lib/ai/tts-provider";
import { getCurrentUser } from "@/lib/auth/session";

export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Not authenticated." }, { status: 401 });
  }

  const status = getServerTTSStatus();
  if (!status.configured) {
    return NextResponse.json(
      {
        configured: false,
        error: "No server TTS key configured; use browser SpeechSynthesis.",
      },
      { status: 503 }
    );
  }

  try {
    const body = (await req.json()) as { text?: string };
    const text = body.text?.trim() || "";
    if (!text) {
      return NextResponse.json({ error: "Text is required." }, { status: 400 });
    }

    const result = await synthesizeSpeechOnServer(text);
    return new NextResponse(result.audioBuffer, {
      status: 200,
      headers: {
        "Content-Type": result.contentType,
        "X-TTS-Provider": result.provider,
      },
    });
  } catch (err) {
    console.error("TTS API error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "TTS failed." },
      { status: 500 }
    );
  }
}
