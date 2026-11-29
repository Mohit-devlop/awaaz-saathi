/**
 * Extensible Speech-to-Text (STT) Provider Architecture.
 * - Default client mode uses Browser Web Speech API (SpeechRecognition).
 * - Server-side mode supports OpenAI Whisper API or Google Gemini Audio STT when keys are configured.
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
  if (process.env.STT_API_KEY?.trim() || process.env.OPENAI_API_KEY?.trim()) {
    return { configured: true, provider: "openai-whisper" };
  }
  if (process.env.GEMINI_API_KEY?.trim()) {
    return { configured: true, provider: "gemini-audio" };
  }
  return { configured: false, provider: "none" };
}

export async function transcribeAudioWithServerSTT(
  audioBlob: Blob,
  languageHint?: string
): Promise<ServerSTTResult> {
  const whisperKey = process.env.STT_API_KEY?.trim() || process.env.OPENAI_API_KEY?.trim();
  if (whisperKey) {
    const formData = new FormData();
    formData.append("file", audioBlob, "recording.webm");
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

  const geminiKey = process.env.GEMINI_API_KEY?.trim();
  if (geminiKey) {
    const model = process.env.GEMINI_MODEL?.trim() || "gemini-2.5-flash";
    const arrayBuffer = await audioBlob.arrayBuffer();
    const base64Audio = Buffer.from(arrayBuffer).toString("base64");
    const mimeType = audioBlob.type || "audio/webm";

    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        model
      )}:generateContent?key=${encodeURIComponent(geminiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [
            {
              role: "user",
              parts: [
                {
                  text: `Transcribe this Indian user's speech accurately in its original spoken language(s) (including Gujarati, Hindi, Hinglish, English, Marathi, Tamil, Telugu, Bengali, or mixed sentences). Output ONLY the exact transcript text with no explanation. Language hint: ${
                    languageHint || "auto"
                  }.`,
                },
                {
                  inlineData: {
                    mimeType,
                    data: base64Audio,
                  },
                },
              ],
            },
          ],
        }),
      }
    );

    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Gemini Audio STT failed (${res.status}): ${errText.slice(0, 200)}`);
    }

    const data = (await res.json()) as {
      candidates?: { content?: { parts?: { text?: string }[] } }[];
    };
    const transcript = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim() ?? "";
    return {
      transcript,
      language: languageHint,
      provider: "gemini-audio",
    };
  }

  throw new Error(
    "Server STT is not configured. Add GEMINI_API_KEY, OPENAI_API_KEY, or STT_API_KEY in .env.local."
  );
}
