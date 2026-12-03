import {
  getGeminiStatus,
  isPlaceholderKey,
  transcribeAudioWithGeminiSDK,
} from "@/lib/ai/gemini-client";

/**
 * Extensible Speech-to-Text (STT) Provider Architecture.
 * - Default client mode uses Browser Web Speech API (SpeechRecognition).
 * - Server-side mode uses OpenAI Whisper API or official Google Gemini SDK audio transcription.
 */

export interface ServerSTTResult {
  transcript: string;
  language?: string;
  provider: string;
}

export function getServerSTTStatus(): {
  configured: boolean;
  provider: "openai-whisper" | "gemini-audio" | "none";
} {
  if (
    !isPlaceholderKey(process.env.STT_API_KEY) ||
    !isPlaceholderKey(process.env.OPENAI_API_KEY)
  ) {
    return { configured: true, provider: "openai-whisper" };
  }
  if (getGeminiStatus().configured) {
    return { configured: true, provider: "gemini-audio" };
  }
  return { configured: false, provider: "none" };
}

export async function transcribeAudioWithServerSTT(
  audioBlob: Blob,
  languageHint?: string
): Promise<ServerSTTResult> {
  const whisperKey = !isPlaceholderKey(process.env.STT_API_KEY)
    ? process.env.STT_API_KEY!.trim()
    : !isPlaceholderKey(process.env.OPENAI_API_KEY)
    ? process.env.OPENAI_API_KEY!.trim()
    : "";

  if (whisperKey) {
    const baseMime = (audioBlob.type || "audio/webm").split(";")[0].trim();
    const ext = baseMime.includes("mp4")
      ? "mp4"
      : baseMime.includes("ogg")
      ? "ogg"
      : baseMime.includes("wav")
      ? "wav"
      : "webm";
    const formData = new FormData();
    formData.append("file", audioBlob, `recording.${ext}`);
    formData.append("model", "whisper-1");
    if (languageHint && languageHint !== "auto") {
      formData.append("language", languageHint.split("-")[0]);
    }

    const res = await fetch("https://api.openai.com/v1/audio/transcriptions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${whisperKey}`,
      },
      body: formData,
      signal: AbortSignal.timeout(15000),
    });

    if (!res.ok) {
      throw new Error(`Whisper STT failed (${res.status})`);
    }

    const data = (await res.json()) as { text?: string; language?: string };
    return {
      transcript: data.text?.trim() ?? "",
      language: data.language,
      provider: "openai-whisper",
    };
  }

  if (getGeminiStatus().configured) {
    const arrayBuffer = await audioBlob.arrayBuffer();
    const base64Audio = Buffer.from(arrayBuffer).toString("base64");
    const cleanMime =
      (audioBlob.type || "audio/webm").split(";")[0].trim() || "audio/webm";
    const result = await transcribeAudioWithGeminiSDK({
      base64Audio,
      mimeType: cleanMime,
      languageHint,
    });

    return {
      transcript: result.transcript,
      language: languageHint,
      provider: "gemini-audio",
    };
  }

  throw new Error(
    "Server STT is not configured. Add GEMINI_API_KEY, OPENAI_API_KEY, or STT_API_KEY in .env.local."
  );
}
