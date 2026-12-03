import { NextRequest, NextResponse } from "next/server";
import {
  BUSY_FALLBACK_MESSAGE,
  classifyGeminiError,
  GeminiServiceError,
  getGeminiStatus,
} from "@/lib/ai/gemini-client";
import { detectLanguage, isSpeechUnclear } from "@/lib/ai/language-detector";
import {
  generateAssistantResponse,
  getActiveLLMConfig,
  LLMNotConfiguredError,
} from "@/lib/ai/llm-provider";
import { getCurrentUser } from "@/lib/auth/session";
import {
  SUPPORTED_LANGUAGES,
  UNCLEAR_SPEECH_MESSAGE,
} from "@/lib/constants/languages";
import { dbRepo } from "@/lib/db/database";
import { fetchLiveIndianWeather } from "@/lib/services/weather";
import { LanguageCode, ModuleId, WeatherResult } from "@/types";

const ALLOWED_LANGUAGES = new Set(SUPPORTED_LANGUAGES.map((l) => l.code));

// Prevent rapid duplicate requests for the same user + text within 2.5s
const recentRequestFingerprints = new Map<string, number>();

const WEATHER_KEYWORDS =
  /(weather|mausam|havaman|rain|barish|paus|temperature|forecast|હવામાન|વરસાદ|मौसम|बारिश|வானிலை|వాతావరణం|আবহাওয়া)/i;

const KNOWN_INDIAN_CITIES = [
  "Ahmedabad", "Surat", "Vadodara", "Rajkot", "Anand", "Bhavnagar", "Jamnagar",
  "Junagadh", "Gandhinagar", "Mumbai", "Pune", "Nashik", "Nagpur", "Delhi",
  "Jaipur", "Udaipur", "Indore", "Bhopal", "Lucknow", "Varanasi", "Patna",
  "Kolkata", "Chennai", "Bengaluru", "Hyderabad", "Kochi", "Chandigarh", "Amritsar",
];

function extractWeatherCity(text: string, fallbackCity: string): string {
  const lower = text.toLowerCase();
  for (const city of KNOWN_INDIAN_CITIES) {
    if (lower.includes(city.toLowerCase())) {
      return city;
    }
  }
  return fallbackCity || "Ahmedabad";
}

export async function POST(req: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json(
        { error: "Please start a session or sign in first." },
        { status: 401 }
      );
    }

    const body = (await req.json().catch(() => ({}))) as {
      message?: string;
      conversationId?: string;
      moduleContext?: ModuleId;
      preferredLanguage?: LanguageCode;
      confidence?: number;
      isVoiceInput?: boolean;
    };

    const text = body.message?.trim() || "";
    const moduleContext: ModuleId = body.moduleContext ?? "assistant";
    const langHint: LanguageCode =
      body.preferredLanguage ?? user.preferredLanguage ?? "auto";

    if (!ALLOWED_LANGUAGES.has(langHint)) {
      return NextResponse.json(
        {
          errorCode: "UNSUPPORTED_LANGUAGE",
          error: `Language "${langHint}" is not supported. Supported: Gujarati, Hindi, English, Hinglish, Marathi, Tamil, Telugu, Bengali, Kannada, Punjabi, Malayalam.`,
        },
        { status: 400 }
      );
    }

    // Duplicate submission guard (only for identical non-empty messages within 2.5s)
    if (text) {
      const fingerprint = `${user.id}:${text.toLowerCase()}`;
      const now = Date.now();
      const prevTime = recentRequestFingerprints.get(fingerprint);
      if (prevTime && now - prevTime < 2500) {
        return NextResponse.json(
          {
            errorCode: "DUPLICATE_REQUEST",
            error: "Your previous request is already being processed. Please wait a moment.",
          },
          { status: 429 }
        );
      }
      recentRequestFingerprints.set(fingerprint, now);
      if (recentRequestFingerprints.size > 200) {
        for (const [k, ts] of recentRequestFingerprints) {
          if (now - ts > 10000) recentRequestFingerprints.delete(k);
        }
      }
    }

    // Ensure or create conversation
    let conversationId = body.conversationId;
    if (conversationId) {
      const owner = await dbRepo.getConversationOwner(conversationId);
      if (owner !== user.id) {
        conversationId = undefined;
      }
    }
    if (!conversationId) {
      const title = text ? text.slice(0, 60) : "New Voice Conversation";
      conversationId = await dbRepo.createConversation(user.id, title, moduleContext);
    }

    // Noise & clarity check for voice inputs
    if (body.isVoiceInput && isSpeechUnclear(text, body.confidence)) {
      const userMsg = await dbRepo.addMessage({
        conversationId,
        role: "user",
        content: text || "[Unclear audio]",
        confidence: body.confidence,
        moduleContext,
        isUnclearSpeech: true,
      });

      const assistantMsg = await dbRepo.addMessage({
        conversationId,
        role: "assistant",
        content: UNCLEAR_SPEECH_MESSAGE,
        detectedLanguage: "Hindi (Hinglish)",
        moduleContext,
        isUnclearSpeech: true,
        sourceLabel: "Live AI",
      });

      return NextResponse.json({
        conversationId,
        userMessage: userMsg,
        assistantMessage: assistantMsg,
        ttsBcp47: "hi-IN",
        unclearSpeech: true,
      });
    }

    if (!text) {
      return NextResponse.json(
        {
          errorCode: "EMPTY_MESSAGE",
          error: "Please enter or speak a question first.",
        },
        { status: 400 }
      );
    }

    const detection = detectLanguage(text, langHint);

    const userMsg = await dbRepo.addMessage({
      conversationId,
      role: "user",
      content: text,
      detectedLanguage: detection.detectedLanguages.join(" + "),
      confidence: body.confidence,
      moduleContext,
    });

    // Optional live weather context when query relates to weather (bounded so chat never stalls)
    let liveWeather: WeatherResult | null = null;
    if (WEATHER_KEYWORDS.test(text)) {
      const targetCity = extractWeatherCity(text, user.location);
      try {
        liveWeather = await Promise.race([
          fetchLiveIndianWeather(targetCity),
          new Promise<null>((resolve) => setTimeout(() => resolve(null), 4000)),
        ]);
      } catch (wxErr) {
        console.warn("Weather fetch skipped:", wxErr);
      }
    }

    const llmCfg = getActiveLLMConfig();
    const geminiStatus = getGeminiStatus();

    if (!llmCfg.configured) {
      const keyNote = geminiStatus.isPlaceholder
        ? "GEMINI_API_KEY in .env.local still contains the placeholder. Replace it with your genuine Google Gemini API key and restart the server."
        : "No conversational LLM API key is currently configured on the server. Add GEMINI_API_KEY to .env.local and restart the server.";

      const honestMessage = liveWeather
        ? `Live Open-Meteo weather fetched for ${liveWeather.locationName}: ${liveWeather.current.temperature}°C (${liveWeather.current.condition}).\n\n${keyNote}`
        : `${keyNote} You can also open the clearly labelled Hackathon Demo Mode to preview sample conversations.`;

      const assistantMsg = await dbRepo.addMessage({
        conversationId,
        role: "assistant",
        content: honestMessage,
        detectedLanguage: detection.primaryLabel,
        moduleContext,
        sourceLabel: liveWeather ? "Live Weather API" : "Setup Required",
      });

      return NextResponse.json({
        conversationId,
        userMessage: userMsg,
        assistantMessage: assistantMsg,
        liveWeather,
        ttsBcp47: detection.ttsBcp47,
        setupRequired: true,
        errorCode: "MISSING_KEY",
      });
    }

    const history = (await dbRepo.getMessages(conversationId))
      .slice(0, -1)
      .filter(
        (m) =>
          (m.role === "user" || m.role === "assistant") &&
          m.sourceLabel !== "Setup Required" &&
          !m.isUnclearSpeech
      )
      .map((m) => ({ role: m.role, content: m.content }));

    try {
      const aiResult = await generateAssistantResponse({
        userMessage: text,
        history,
        userCategory: user.category,
        preferredLanguage: langHint,
        userLocation: user.location,
        moduleContext,
        detection,
        liveWeather,
      });

      const assistantMsg = await dbRepo.addMessage({
        conversationId,
        role: "assistant",
        content: aiResult.reply,
        detectedLanguage: aiResult.detectedLanguage,
        moduleContext,
        pendingAction: aiResult.pendingAction,
        sourceLabel: liveWeather ? "Live Weather API" : "Live AI",
      });

      return NextResponse.json({
        conversationId,
        userMessage: userMsg,
        assistantMessage: assistantMsg,
        liveWeather,
        ttsBcp47: aiResult.ttsBcp47,
        provider: {
          name: aiResult.providerName,
          model: aiResult.modelName,
          primaryModel: aiResult.primaryModel,
          usedBackupModel: Boolean(aiResult.usedBackupModel),
        },
        backupModelNotice: aiResult.usedBackupModel
          ? `Primary model (${aiResult.primaryModel}) was busy; answered using verified backup model (${aiResult.modelName}).`
          : null,
        setupRequired: false,
      });
    } catch (aiErr) {
      const classified =
        aiErr instanceof GeminiServiceError
          ? aiErr
          : classifyGeminiError(aiErr);

      const isTemporaryBusy =
        classified.code === "MODEL_UNAVAILABLE" ||
        classified.code === "TIMEOUT" ||
        classified.code === "NETWORK_ERROR" ||
        classified.code === "QUOTA_EXCEEDED";

      const baseMsg = isTemporaryBusy
        ? BUSY_FALLBACK_MESSAGE
        : classified.userFriendlyMessage;

      const errorReply = liveWeather
        ? `Live Open-Meteo weather for ${liveWeather.locationName}: ${liveWeather.current.temperature}°C (${liveWeather.current.condition}).\n\n${baseMsg}`
        : baseMsg;

      const assistantMsg = await dbRepo.addMessage({
        conversationId,
        role: "assistant",
        content: errorReply,
        detectedLanguage: detection.primaryLabel,
        moduleContext,
        sourceLabel: liveWeather ? "Live Weather API" : "Setup Required",
      });

      return NextResponse.json(
        {
          conversationId,
          userMessage: userMsg,
          assistantMessage: assistantMsg,
          liveWeather,
          ttsBcp47: detection.ttsBcp47,
          errorCode: classified.code,
          error: classified.userFriendlyMessage,
          busyFallback: isTemporaryBusy,
          retryAfterSeconds: classified.retryAfterSeconds ?? null,
          setupRequired:
            classified.code === "MISSING_KEY" ||
            classified.code === "INVALID_KEY" ||
            classified.code === "PERMISSION_DENIED",
        },
        { status: 200 }
      );
    }
  } catch (err) {
    if (err instanceof LLMNotConfiguredError) {
      return NextResponse.json(
        { error: err.message, setupRequired: true, errorCode: "MISSING_KEY" },
        { status: 503 }
      );
    }
    const classified = classifyGeminiError(err);
    return NextResponse.json(
      {
        errorCode: classified.code,
        error: classified.userFriendlyMessage,
      },
      { status: classified.statusCode }
    );
  }
}
