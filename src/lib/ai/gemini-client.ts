import { GoogleGenAI } from "@google/genai";

export const DEFAULT_GEMINI_MODEL = "gemini-2.5-flash";

const PLACEHOLDER_PATTERNS = [
  "your_actual_gemini_api_key_here",
  "your_gemini_api_key",
  "your_api_key",
  "replace-with",
  "paste_your",
  "insert_your",
  "example",
];

export type GeminiErrorCode =
  | "MISSING_KEY"
  | "INVALID_KEY"
  | "QUOTA_EXCEEDED"
  | "NETWORK_ERROR"
  | "TIMEOUT"
  | "UNSUPPORTED_LANGUAGE"
  | "EMPTY_MESSAGE"
  | "UNKNOWN";

export class GeminiServiceError extends Error {
  code: GeminiErrorCode;
  statusCode: number;
  userFriendlyMessage: string;

  constructor(
    code: GeminiErrorCode,
    statusCode: number,
    userFriendlyMessage: string,
    internalDetail?: string
  ) {
    super(internalDetail || userFriendlyMessage);
    this.name = "GeminiServiceError";
    this.code = code;
    this.statusCode = statusCode;
    this.userFriendlyMessage = userFriendlyMessage;
  }
}

export function isPlaceholderKey(raw?: string): boolean {
  const trimmed = raw?.trim() || "";
  if (!trimmed) return true;
  const lower = trimmed.toLowerCase();
  return PLACEHOLDER_PATTERNS.some((p) => lower.includes(p));
}

export function isGeminiConfigured(): boolean {
  return !isPlaceholderKey(process.env.GEMINI_API_KEY);
}

export function getGeminiStatus(): {
  configured: boolean;
  isPlaceholder: boolean;
  model: string;
} {
  const raw = process.env.GEMINI_API_KEY?.trim() || "";
  const placeholder = Boolean(raw) && isPlaceholderKey(raw);
  return {
    configured: Boolean(raw) && !placeholder,
    isPlaceholder: placeholder,
    model: process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL,
  };
}

/**
 * Strips any accidental API key or key=... query string before logging or returning messages.
 */
export function redactSecrets(input: string): string {
  return input
    .replace(/AIza[0-9A-Za-z\-_]{20,}/g, "[REDACTED_API_KEY]")
    .replace(/([?&]key=)[^&\s]+/gi, "$1[REDACTED]");
}

export function classifyGeminiError(err: unknown): GeminiServiceError {
  if (err instanceof GeminiServiceError) return err;

  const rawMsg = redactSecrets(
    err instanceof Error ? err.message : String(err ?? "Unknown Gemini error")
  );
  const lower = rawMsg.toLowerCase();

  if (err instanceof Error && err.name === "AbortError") {
    return new GeminiServiceError(
      "TIMEOUT",
      504,
      "Gemini AI took too long to respond. Please try a shorter question or try again in a moment.",
      rawMsg
    );
  }

  if (
    lower.includes("api_key_invalid") ||
    lower.includes("api key not valid") ||
    lower.includes("invalid api key") ||
    lower.includes("permission_denied") ||
    lower.includes("401") ||
    lower.includes("403")
  ) {
    return new GeminiServiceError(
      "INVALID_KEY",
      401,
      "Your GEMINI_API_KEY appears invalid or lacks permission. Please verify the key in .env.local from Google AI Studio and restart the server.",
      rawMsg
    );
  }

  if (
    lower.includes("429") ||
    lower.includes("quota") ||
    lower.includes("resource_exhausted") ||
    lower.includes("rate limit")
  ) {
    return new GeminiServiceError(
      "QUOTA_EXCEEDED",
      429,
      "Gemini API rate limit or quota was exceeded. Please wait a minute and try again, or check your Google AI Studio quota.",
      rawMsg
    );
  }

  if (
    lower.includes("enotfound") ||
    lower.includes("econnrefused") ||
    lower.includes("etimedout") ||
    lower.includes("fetch failed") ||
    lower.includes("network")
  ) {
    return new GeminiServiceError(
      "NETWORK_ERROR",
      503,
      "Could not reach Google Gemini servers due to a network issue. Check your internet connection and try again.",
      rawMsg
    );
  }

  return new GeminiServiceError(
    "UNKNOWN",
    500,
    "Gemini AI encountered an unexpected issue while generating a reply. Please try again.",
    rawMsg
  );
}

function getClient(): { ai: GoogleGenAI; model: string } {
  const status = getGeminiStatus();
  if (!status.configured) {
    throw new GeminiServiceError(
      "MISSING_KEY",
      503,
      status.isPlaceholder
        ? "GEMINI_API_KEY in .env.local is still set to the placeholder value. Paste your genuine Google Gemini API key into .env.local and restart the server."
        : "GEMINI_API_KEY is not configured in .env.local. Add your Google Gemini API key to .env.local and restart the server."
    );
  }

  const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY!.trim() });
  return { ai, model: status.model };
}

export async function generateWithGeminiSDK(params: {
  systemPrompt: string;
  history: { role: "user" | "assistant" | "system"; content: string }[];
  userMessage: string;
  responseMimeType?: string;
  timeoutMs?: number;
}): Promise<{ text: string; model: string }> {
  const { ai, model } = getClient();

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), params.timeoutMs ?? 25000);

  try {
    const contents = [
      ...params.history
        .filter((m) => m.role === "user" || m.role === "assistant")
        .map((m) => ({
          role: m.role === "assistant" ? ("model" as const) : ("user" as const),
          parts: [{ text: m.content }],
        })),
      {
        role: "user" as const,
        parts: [{ text: params.userMessage }],
      },
    ];

    const response = await ai.models.generateContent({
      model,
      contents,
      config: {
        systemInstruction: params.systemPrompt,
        temperature: 0.4,
        ...(params.responseMimeType
          ? { responseMimeType: params.responseMimeType }
          : {}),
        abortSignal: controller.signal,
      },
    });

    const text = response.text?.trim() || "";
    if (!text) {
      throw new GeminiServiceError(
        "UNKNOWN",
        502,
        "Gemini returned an empty response. Please try asking again."
      );
    }

    return { text, model };
  } catch (err) {
    throw classifyGeminiError(err);
  } finally {
    clearTimeout(timeout);
  }
}

export async function transcribeAudioWithGeminiSDK(params: {
  base64Audio: string;
  mimeType: string;
  languageHint?: string;
}): Promise<{ transcript: string; model: string }> {
  const { ai, model } = getClient();

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 25000);

  try {
    const response = await ai.models.generateContent({
      model,
      contents: [
        {
          role: "user",
          parts: [
            {
              text: `Transcribe this Indian speaker's voice recording accurately in its original spoken language(s) (Gujarati, Hindi, English, Hinglish, Marathi, Tamil, Telugu, Bengali, or mixed code-switched speech). Return ONLY the exact spoken transcript text. Language hint: ${
                params.languageHint || "auto"
              }.`,
            },
            {
              inlineData: {
                mimeType: params.mimeType || "audio/webm",
                data: params.base64Audio,
              },
            },
          ],
        },
      ],
      config: {
        temperature: 0.1,
        abortSignal: controller.signal,
      },
    });

    return {
      transcript: response.text?.trim() || "",
      model,
    };
  } catch (err) {
    throw classifyGeminiError(err);
  } finally {
    clearTimeout(timeout);
  }
}

export async function verifyGeminiConnection(): Promise<{
  ok: boolean;
  model: string;
  errorCode?: GeminiErrorCode;
  message: string;
}> {
  const status = getGeminiStatus();
  if (!status.configured) {
    return {
      ok: false,
      model: status.model,
      errorCode: "MISSING_KEY",
      message: status.isPlaceholder
        ? "GEMINI_API_KEY in .env.local still has the placeholder value."
        : "GEMINI_API_KEY is not set in .env.local.",
    };
  }

  try {
    const res = await generateWithGeminiSDK({
      systemPrompt: "Reply with exactly: OK",
      history: [],
      userMessage: "Ping",
      timeoutMs: 10000,
    });
    return {
      ok: Boolean(res.text),
      model: res.model,
      message: "Google Gemini SDK connected and verified.",
    };
  } catch (err) {
    const classified = classifyGeminiError(err);
    return {
      ok: false,
      model: status.model,
      errorCode: classified.code,
      message: classified.userFriendlyMessage,
    };
  }
}
