import { OFFICIAL_SCHEMES } from "@/lib/constants/schemes";
import {
  DEFAULT_GEMINI_MODEL,
  generateWithGeminiSDK,
  getGeminiStatus,
  isPlaceholderKey,
} from "@/lib/ai/gemini-client";
import { formatCurrentIstContext } from "@/lib/ai/date-context";
import { LanguageDetectionResult } from "@/lib/ai/language-detector";
import { normalizePendingAction } from "@/lib/ai/pending-action";
import {
  ChatMessage,
  LanguageCode,
  ModuleId,
  PendingAction,
  UserCategory,
  WeatherResult,
} from "@/types";

export interface LLMGenerationInput {
  userMessage: string;
  history: Pick<ChatMessage, "role" | "content">[];
  userCategory: UserCategory;
  preferredLanguage: LanguageCode;
  userLocation: string;
  moduleContext: ModuleId;
  detection: LanguageDetectionResult;
  liveWeather?: WeatherResult | null;
}

export interface LLMGenerationOutput {
  reply: string;
  detectedLanguage: string;
  ttsBcp47: string;
  pendingAction: PendingAction | null;
  providerName: string;
  modelName: string;
  primaryModel?: string;
  usedBackupModel?: boolean;
}

export class LLMNotConfiguredError extends Error {
  constructor() {
    super(
      "No conversational LLM API key is configured on the server. Add GEMINI_API_KEY or OPENAI_API_KEY to .env.local."
    );
    this.name = "LLMNotConfiguredError";
  }
}

export function getActiveLLMConfig(): {
  configured: boolean;
  provider: "gemini" | "openai" | "openai-compatible" | "none";
  model: string | null;
} {
  const geminiStatus = getGeminiStatus();
  if (geminiStatus.configured) {
    return {
      configured: true,
      provider: "gemini",
      model: geminiStatus.model || DEFAULT_GEMINI_MODEL,
    };
  }
  if (!isPlaceholderKey(process.env.OPENAI_API_KEY)) {
    return {
      configured: true,
      provider: "openai",
      model: process.env.OPENAI_MODEL?.trim() || "gpt-4o-mini",
    };
  }
  if (
    process.env.LLM_BASE_URL?.trim() &&
    !isPlaceholderKey(process.env.LLM_API_KEY)
  ) {
    return {
      configured: true,
      provider: "openai-compatible",
      model: process.env.LLM_MODEL?.trim() || "llama-3.3-70b-versatile",
    };
  }
  return { configured: false, provider: "none", model: null };
}

const SCHEME_QUERY_REGEX =
  /(scheme|yojana|sarkari|subsidy|pension|ayushman|kisan|mudra|fasal|bima|awas|eshram|loan|યોજના|योजना|सरकारी|पेंशन)/i;

function buildSystemPrompt(input: LLMGenerationInput): string {
  const needsSchemeDetails =
    input.moduleContext === "yojana" || SCHEME_QUERY_REGEX.test(input.userMessage);

  const schemesSection = needsSchemeDetails
    ? `VERIFIED OFFICIAL SCHEMES:\n${OFFICIAL_SCHEMES.map(
        (s) => `- ${s.shortName} (${s.officialUrl}, helpline ${s.helpline}): ${s.summary}`
      ).join("\n")}`
    : `Official schemes available in Yojana Saathi: PM-KISAN, Ayushman Bharat PM-JAY, PM Mudra, PMFBY, Atal Pension, PMAY, e-Shram.`;

  const weatherSection = input.liveWeather
    ? `LIVE WEATHER (${input.liveWeather.locationName}): ${input.liveWeather.current.temperature}°C, ${input.liveWeather.current.condition}, Humidity ${input.liveWeather.current.humidity}%. Next days: ${input.liveWeather.daily
        .slice(0, 3)
        .map((d) => `${d.date}: ${d.condition} ${d.tempMax}/${d.tempMin}°C (rain ${d.precipitationProb}%)`)
        .join(" | ")}`
    : "";

  const currentIst = formatCurrentIstContext();

  return `You are **Awaaz Saathi**, India's friendly, respectful, voice-first AI assistant, developed by Mohit Sadhu.
CURRENT DATE & TIME (IST): ${currentIst}
Profile: ${input.userCategory} | Module: ${input.moduleContext} | Preferred Lang: ${input.preferredLanguage} | Detected: ${input.detection.detectedLanguages.join(", ")} | City: ${input.userLocation}

RULES:
1. Reply concisely & naturally (ideal for voice playback) in Gujarati, Hindi, English, Hinglish, Marathi, Tamil, Telugu, Bengali, or the user's requested/spoken language.
2. Explain complex topics simply. Remember context and ask follow-up questions if needed. Never fabricate facts, prices, or dosages. Always use the CURRENT DATE & TIME (IST) above when answering today's day/var, date, time, or tomorrow.
3. Crop disease: ask follow-up questions and advise local KVK verification before chemicals.
4. Business sales/expenses/orders or reminders: NEVER guess amounts/dates; emit pendingAction (needsClarification=true if missing).
${schemesSection}
${weatherSection}

RETURN STRICT JSON ONLY:
{"reply":"string","detectedLanguage":"string","ttsBcp47":"hi-IN|gu-IN|en-IN|mr-IN|ta-IN|te-IN|bn-IN|kn-IN|pa-IN|ml-IN","pendingAction":null|{"type":"transaction","transactionType":"sale|expense|order","amount":number|null,"item":"string","customerName":"string?","notes":"string?","needsClarification":boolean,"clarificationPrompt":"string?"}|{"type":"reminder","title":"string","dueAt":"string|null","category":"reminder|task","needsClarification":boolean,"clarificationPrompt":"string?"}}`;
}

const VALID_TTS_BCP47 = new Set([
  "hi-IN",
  "gu-IN",
  "en-IN",
  "mr-IN",
  "ta-IN",
  "te-IN",
  "bn-IN",
  "kn-IN",
  "pa-IN",
  "ml-IN",
]);

function safeParseLLMJson(
  rawText: string,
  fallbackBcp47: string,
  fallbackLang: string
): Omit<LLMGenerationOutput, "providerName" | "modelName"> {
  const cleaned = rawText
    .trim()
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  const tryParseObject = (candidate: string): Record<string, unknown> | null => {
    try {
      const parsed = JSON.parse(candidate) as unknown;
      if (Array.isArray(parsed) && parsed[0] && typeof parsed[0] === "object") {
        return parsed[0] as Record<string, unknown>;
      }
      if (parsed && typeof parsed === "object") {
        return parsed as Record<string, unknown>;
      }
    } catch {
      // ignore
    }
    return null;
  };

  let parsed = tryParseObject(cleaned);
  if (!parsed) {
    const firstBrace = cleaned.indexOf("{");
    const lastBrace = cleaned.lastIndexOf("}");
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      parsed = tryParseObject(cleaned.slice(firstBrace, lastBrace + 1));
    }
  }

  if (parsed) {
    const rawTts = typeof parsed.ttsBcp47 === "string" ? parsed.ttsBcp47.trim() : "";
    return {
      reply:
        typeof parsed.reply === "string" && parsed.reply.trim()
          ? parsed.reply.trim()
          : rawText.trim(),
      detectedLanguage:
        typeof parsed.detectedLanguage === "string" && parsed.detectedLanguage.trim()
          ? parsed.detectedLanguage.trim()
          : fallbackLang,
      ttsBcp47: VALID_TTS_BCP47.has(rawTts) ? rawTts : fallbackBcp47,
      pendingAction: normalizePendingAction(parsed.pendingAction),
    };
  }

  return {
    reply: rawText.trim(),
    detectedLanguage: fallbackLang,
    ttsBcp47: fallbackBcp47,
    pendingAction: null,
  };
}

export async function generateAssistantResponse(
  input: LLMGenerationInput
): Promise<LLMGenerationOutput> {
  const cfg = getActiveLLMConfig();
  if (!cfg.configured || !cfg.model) {
    throw new LLMNotConfiguredError();
  }

  const systemPrompt = buildSystemPrompt(input);
  // Keep last 6 turns to minimize latency & token cost while preserving context
  const recentHistory = input.history.slice(-6);

  if (cfg.provider === "gemini") {
    const sdkResult = await generateWithGeminiSDK({
      systemPrompt,
      history: recentHistory,
      userMessage: input.userMessage,
      responseMimeType: "application/json",
    });

    const parsed = safeParseLLMJson(
      sdkResult.text,
      input.detection.ttsBcp47,
      input.detection.primaryLabel
    );
    return {
      ...parsed,
      providerName: "Google Gemini (Official SDK)",
      modelName: sdkResult.model,
      primaryModel: sdkResult.primaryModel,
      usedBackupModel: sdkResult.usedBackupModel,
    };
  }

  // OpenAI or OpenAI-compatible fallback
  const isCustom = cfg.provider === "openai-compatible";
  const baseUrl = (
    isCustom ? process.env.LLM_BASE_URL!.trim() : "https://api.openai.com/v1"
  ).replace(/\/+$/, "");
  const apiKey = isCustom
    ? process.env.LLM_API_KEY!.trim()
    : process.env.OPENAI_API_KEY!.trim();

  const messages = [
    { role: "system", content: systemPrompt },
    ...recentHistory.map((m) => ({
      role: m.role === "assistant" ? "assistant" : "user",
      content: m.content,
    })),
    { role: "user", content: input.userMessage },
  ];

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);

  try {
    const res = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: cfg.model,
        messages,
        temperature: 0.4,
        response_format: { type: "json_object" },
      }),
      signal: controller.signal,
    });

    if (!res.ok) {
      throw new Error(`LLM API error (${res.status})`);
    }

    const data = (await res.json()) as {
      choices?: { message?: { content?: string } }[];
    };
    const rawText =
      data.choices?.[0]?.message?.content ??
      "Maaf kijiye, main abhi jawaab nahi bana paaya.";

    const parsed = safeParseLLMJson(
      rawText,
      input.detection.ttsBcp47,
      input.detection.primaryLabel
    );
    return {
      ...parsed,
      providerName: isCustom ? "OpenAI-Compatible LLM" : "OpenAI",
      modelName: cfg.model,
    };
  } finally {
    clearTimeout(timer);
  }
}
