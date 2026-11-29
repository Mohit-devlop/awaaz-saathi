import { OFFICIAL_SCHEMES } from "@/lib/constants/schemes";
import {
  DEFAULT_GEMINI_MODEL,
  generateWithGeminiSDK,
  getGeminiStatus,
  isPlaceholderKey,
} from "@/lib/ai/gemini-client";
import { LanguageDetectionResult } from "@/lib/ai/language-detector";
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

function buildSystemPrompt(input: LLMGenerationInput): string {
  const schemesBrief = OFFICIAL_SCHEMES.map(
    (s) => `- ${s.shortName} (${s.officialUrl}, helpline ${s.helpline}): ${s.summary}`
  ).join("\n");

  const weatherSection = input.liveWeather
    ? `\nLIVE WEATHER DATA (from Open-Meteo API for ${input.liveWeather.locationName}, ${input.liveWeather.adminRegion}):
Current: ${input.liveWeather.current.temperature}°C, ${input.liveWeather.current.condition}, Humidity ${input.liveWeather.current.humidity}%, Wind ${input.liveWeather.current.windSpeed} km/h.
Forecast: ${input.liveWeather.daily
        .slice(0, 3)
        .map(
          (d) =>
            `${d.date}: ${d.condition}, Max ${d.tempMax}°C / Min ${d.tempMin}°C, Rain chance ${d.precipitationProb}%`
        )
        .join(" | ")}`
    : "\nNo live weather fetch attached for this turn.";

  return `You are **Awaaz Saathi**, India's friendly, respectful, patient, voice-first AI personal assistant.
User Category: ${input.userCategory} (farmer | shopkeeper | senior | citizen)
Active Module: ${input.moduleContext}
User Preferred Language: ${input.preferredLanguage}
Detected Spoken Language(s): ${input.detection.detectedLanguages.join(", ")} (Code-switched: ${input.detection.isCodeSwitched})
User Default Location: ${input.userLocation}

CORE BEHAVIOR & MULTILINGUAL RULES:
1. Understand and respond naturally in Gujarati, Hindi, English, Hinglish, Marathi, Tamil, Telugu, Bengali, Kannada, Punjabi, or Malayalam — and seamlessly handle mixed-language sentences (code-switching).
2. Always match the user's preferred or spoken language unless they explicitly ask for a different language (e.g., "explain in Gujarati"). Use clear, natural, everyday phrasing suited for voice playback.
3. Explain complicated topics (government schemes, finance, farming, digital tools) in simple, easy-to-follow steps without heavy jargon.
4. Remember the full conversation context, handle follow-up questions gracefully, and ask helpful clarifying follow-up questions whenever details are missing.
5. NEVER fabricate facts, prices, dates, schemes, or medical/pesticide dosages. If uncertain, state clearly what is verified vs what should be checked locally.
6. For Farmer crop issues: ask relevant follow-up questions (crop name, leaf/stem symptoms, irrigation/rain) and give cautious preliminary guidance recommending local Krishi Vigyan Kendra (KVK) verification before applying chemicals.
7. For Business sales, expenses, or customer orders: NEVER assume or guess amounts, item names, or customer names. Extract a pendingAction with needsClarification=true if any critical field (like amount for sale/expense) is missing or ambiguous.
8. For Reminders / Tasks: Extract a pendingAction with needsClarification=true if the task title or time is unclear.
9. For Government Schemes (Yojana): Prioritize the verified official schemes below and clearly distinguish official portal facts (.gov.in) from general guidance.

VERIFIED OFFICIAL SCHEMES REFERENCE:
${schemesBrief}
${weatherSection}

OUTPUT FORMAT (STRICT JSON ONLY, no markdown fences):
{
  "reply": "Your concise, polite, helpful spoken-friendly answer in the user's language",
  "detectedLanguage": "Human-readable language name(s), e.g. Gujarati + Hindi",
  "ttsBcp47": "Best BCP-47 speech code for reading your reply aloud: hi-IN | gu-IN | en-IN | mr-IN | ta-IN | te-IN | bn-IN | kn-IN | pa-IN | ml-IN",
  "pendingAction": null OR one of:
    {
      "type": "transaction",
      "transactionType": "sale" | "expense" | "order",
      "amount": number | null,
      "item": "string",
      "customerName": "string optional",
      "notes": "string optional",
      "needsClarification": boolean,
      "clarificationPrompt": "string optional"
    }
    OR
    {
      "type": "reminder",
      "title": "string",
      "dueAt": "string or null",
      "category": "reminder" | "task",
      "needsClarification": boolean,
      "clarificationPrompt": "string optional"
    }
}`;
}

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

  try {
    const parsed = JSON.parse(cleaned) as Record<string, unknown>;
    return {
      reply:
        typeof parsed.reply === "string" && parsed.reply.trim()
          ? parsed.reply.trim()
          : rawText.trim(),
      detectedLanguage:
        typeof parsed.detectedLanguage === "string"
          ? parsed.detectedLanguage
          : fallbackLang,
      ttsBcp47:
        typeof parsed.ttsBcp47 === "string" ? parsed.ttsBcp47 : fallbackBcp47,
      pendingAction: (parsed.pendingAction as PendingAction | null) ?? null,
    };
  } catch {
    return {
      reply: rawText.trim(),
      detectedLanguage: fallbackLang,
      ttsBcp47: fallbackBcp47,
      pendingAction: null,
    };
  }
}

export async function generateAssistantResponse(
  input: LLMGenerationInput
): Promise<LLMGenerationOutput> {
  const cfg = getActiveLLMConfig();
  if (!cfg.configured || !cfg.model) {
    throw new LLMNotConfiguredError();
  }

  const systemPrompt = buildSystemPrompt(input);
  const recentHistory = input.history.slice(-10);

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
  const timer = setTimeout(() => controller.abort(), 25000);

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
