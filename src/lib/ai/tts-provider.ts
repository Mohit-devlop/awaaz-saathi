/**
 * Extensible Text-to-Speech (TTS) Provider Architecture.
 * - Default client mode uses Browser SpeechSynthesis with smart Indian language voice matching.
 * - Server-side adapter supports ElevenLabs or OpenAI TTS when configured.
 */

export function getServerTTSStatus(): {
  configured: boolean;
  provider: "elevenlabs" | "openai-tts" | "none";
} {
  if (process.env.ELEVENLABS_API_KEY?.trim()) {
    return { configured: true, provider: "elevenlabs" };
  }
  if (process.env.OPENAI_API_KEY?.trim() && process.env.TTS_PROVIDER === "openai") {
    return { configured: true, provider: "openai-tts" };
  }
  return { configured: false, provider: "none" };
}

export async function synthesizeSpeechOnServer(text: string): Promise<{
  audioBuffer: ArrayBuffer;
  contentType: string;
  provider: string;
}> {
  const elevenKey = process.env.ELEVENLABS_API_KEY?.trim();
  if (elevenKey) {
    const voiceId = process.env.ELEVENLABS_VOICE_ID?.trim() || "21m00Tcm4TlvDq8ikWAM";
    const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voiceId}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "xi-api-key": elevenKey,
      },
      body: JSON.stringify({
        text: text.slice(0, 1200),
        model_id: "eleven_multilingual_v2",
      }),
    });
    if (!res.ok) {
      throw new Error(`ElevenLabs TTS failed (${res.status})`);
    }
    return {
      audioBuffer: await res.arrayBuffer(),
      contentType: "audio/mpeg",
      provider: "elevenlabs",
    };
  }

  const openaiKey = process.env.OPENAI_API_KEY?.trim();
  if (openaiKey && process.env.TTS_PROVIDER === "openai") {
    const res = await fetch("https://api.openai.com/v1/audio/speech", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${openaiKey}`,
      },
      body: JSON.stringify({
        model: "gpt-4o-mini-tts",
        voice: "alloy",
        input: text.slice(0, 1200),
      }),
    });
    if (!res.ok) {
      throw new Error(`OpenAI TTS failed (${res.status})`);
    }
    return {
      audioBuffer: await res.arrayBuffer(),
      contentType: "audio/mpeg",
      provider: "openai-tts",
    };
  }

  throw new Error("No server TTS provider configured; using browser speech synthesis.");
}
