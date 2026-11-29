import { NextRequest, NextResponse } from "next/server";
import { detectLanguage, isSpeechUnclear } from "@/lib/ai/language-detector";
import {
  generateAssistantResponse,
  getActiveLLMConfig,
  LLMNotConfiguredError,
} from "@/lib/ai/llm-provider";
import { getCurrentUser } from "@/lib/auth/session";
import { UNCLEAR_SPEECH_MESSAGE } from "@/lib/constants/languages";
import { dbRepo } from "@/lib/db/database";
import { fetchLiveIndianWeather } from "@/lib/services/weather";
import { LanguageCode, ModuleId, WeatherResult } from "@/types";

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

    const body = (await req.json()) as {
      message?: string;
      conversationId?: string;
      moduleContext?: ModuleId;
      preferredLanguage?: LanguageCode;
      confidence?: number;
      isVoiceInput?: boolean;
    };

    const text = body.message?.trim() || "";
    const moduleContext: ModuleId = body.moduleContext ?? "assistant";
    const langHint: LanguageCode = body.preferredLanguage ?? user.preferredLanguage ?? "auto";

    // Ensure or create conversation
    let conversationId = body.conversationId;
    if (conversationId) {
      const owner = dbRepo.getConversationOwner(conversationId);
      if (owner !== user.id) {
        conversationId = undefined;
      }
    }
    if (!conversationId) {
      const title = text ? text.slice(0, 60) : "New Voice Conversation";
      conversationId = dbRepo.createConversation(user.id, title, moduleContext);
    }

    // Noise & clarity check for voice inputs
    if (body.isVoiceInput && isSpeechUnclear(text, body.confidence)) {
      const userMsg = dbRepo.addMessage({
        conversationId,
        role: "user",
        content: text || "[Unclear audio]",
        confidence: body.confidence,
        moduleContext,
        isUnclearSpeech: true,
      });

      const assistantMsg = dbRepo.addMessage({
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
        { error: "Message text cannot be empty." },
        { status: 400 }
      );
    }

    const detection = detectLanguage(text, langHint);

    // Save user message first
    const userMsg = dbRepo.addMessage({
      conversationId,
      role: "user",
      content: text,
      detectedLanguage: detection.detectedLanguages.join(" + "),
      confidence: body.confidence,
      moduleContext,
    });

    // Optional live weather context when query relates to weather
    let liveWeather: WeatherResult | null = null;
    if (WEATHER_KEYWORDS.test(text)) {
      const targetCity = extractWeatherCity(text, user.location);
      try {
        liveWeather = await fetchLiveIndianWeather(targetCity);
      } catch (wxErr) {
        console.warn("Weather fetch skipped:", wxErr);
      }
    }

    const llmCfg = getActiveLLMConfig();
    if (!llmCfg.configured) {
      const honestMessage = liveWeather
        ? `Live Open-Meteo weather fetched for ${liveWeather.locationName}: ${liveWeather.current.temperature}°C (${liveWeather.current.condition}).\n\nHowever, no conversational LLM API key is currently configured on the server. To enable full multilingual AI answers, add GEMINI_API_KEY or OPENAI_API_KEY to .env.local. You can also explore the clearly labelled Hackathon Demo Mode.`
        : "No LLM API key is configured on the server yet. Awaaz Saathi never fakes AI responses. Please add GEMINI_API_KEY or OPENAI_API_KEY to .env.local and restart the server, or open the clearly labelled Hackathon Demo Mode to preview end-to-end voice scenarios.";

      const assistantMsg = dbRepo.addMessage({
        conversationId,
        role: "assistant",
        content: honestMessage,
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
          setupRequired: true,
        },
        { status: 200 }
      );
    }

    const history = dbRepo
      .getMessages(conversationId)
      .slice(0, -1)
      .filter((m) => m.role === "user" || m.role === "assistant")
      .map((m) => ({ role: m.role, content: m.content }));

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

    const assistantMsg = dbRepo.addMessage({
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
      },
      setupRequired: false,
    });
  } catch (err) {
    if (err instanceof LLMNotConfiguredError) {
      return NextResponse.json(
        { error: err.message, setupRequired: true },
        { status: 503 }
      );
    }
    console.error("Chat API error:", err);
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Failed to process AI request.",
      },
      { status: 500 }
    );
  }
}
