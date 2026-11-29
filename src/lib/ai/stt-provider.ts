/**
 * Extensible Speech-to-Text (STT) Provider Architecture.
 * - Default client mode uses Browser Web Speech API (SpeechRecognition).
 * - Server-side mode supports OpenAI Whisper API when OPENAI_API_KEY or STT_API_KEY is configured.
 */

export interface ServerSTTResult {
  transcript: string;
  language?: string;
  provider: string;
}

export function getServerSTTStatus(): {
  configured: boolean;
  provider: "openai-whisper" | "none";
} {
  const key = process.env.STT_API_KEY?.trim() || process.env.OPENAI_API_KEY?.trim();
  if (key) {
    return { configured: true, provider: "openai-whisper" };
  }
  return { configured: false, provider: "none" };
}

export async function transcribeAudioWithServerSTT(
  audioBlob: Blob,
  languageHint?: string
): Promise<ServerSTTResult> {
  const apiKey = process.env.STT_API_KEY?.trim() || process.env.OPENAI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error(
      "Server STT is not configured. Add OPENAI_API_KEY or STT_API_KEY in .env.local, or use Browser Speech Recognition."
    );
  }

  const formData = new FormData();
  formData.append("file", audioBlob, "recording.webm");
  formData.append("model", "whisper-1");
  if (languageHint && languageHint !== "auto") {
    formData.append("language", languageHint.split("-")[0]);
  }

  const res = await fetch("https://api.openai.com/v1/audio/transcriptions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
    },
    body: formData,
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Whisper STT failed (${res.status}): ${errText.slice(0, 200)}`);
  }

  const data = (await res.json()) as { text?: string; language?: string };
  return {
    transcript: data.text?.trim() ?? "",
    language: data.language,
    provider: "openai-whisper",
  };
}
