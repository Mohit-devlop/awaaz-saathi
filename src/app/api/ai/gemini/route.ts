import { NextRequest, NextResponse } from "next/server";
import { detectLanguage } from "@/lib/ai/language-detector";
import {
  classifyGeminiError,
  GeminiServiceError,
  getGeminiStatus,
  verifyGeminiConnection,
} from "@/lib/ai/gemini-client";
import { generateAssistantResponse } from "@/lib/ai/llm-provider";
import { getCurrentUser } from "@/lib/auth/session";
import { SUPPORTED_LANGUAGES } from "@/lib/constants/languages";
import { LanguageCode, ModuleId, UserCategory } from "@/types";

const ALLOWED_LANGUAGES = new Set(SUPPORTED_LANGUAGES.map((l) => l.code));

export async function GET(req: NextRequest) {
  const status = getGeminiStatus();
  const verify = req.nextUrl.searchParams.get("verify") === "true";
  const force = req.nextUrl.searchParams.get("force") === "true";

  if (verify) {
    const check = await verifyGeminiConnection(force);
    return NextResponse.json(
      {
        provider: "google-genai-sdk",
        ...status,
        verified: check.ok,
        activeModel: check.model,
        errorCode: check.errorCode ?? null,
        message: check.message,
      },
      { status: check.ok ? 200 : 503 }
    );
  }

  return NextResponse.json({
    provider: "google-genai-sdk",
    ...status,
  });
}

export async function POST(req: NextRequest) {
  try {
    const user = await getCurrentUser();
    const body = (await req.json().catch(() => ({}))) as {
      message?: string;
      history?: { role: "user" | "assistant"; content: string }[];
      language?: string;
      category?: UserCategory;
      location?: string;
      moduleContext?: ModuleId;
    };

    const message = body.message?.trim() || "";
    if (!message) {
      return NextResponse.json(
        {
          errorCode: "EMPTY_MESSAGE",
          error: "Please speak or type a message before sending.",
        },
        { status: 400 }
      );
    }

    const requestedLang = (body.language?.trim() || user?.preferredLanguage || "auto") as LanguageCode;
    if (!ALLOWED_LANGUAGES.has(requestedLang)) {
      return NextResponse.json(
        {
          errorCode: "UNSUPPORTED_LANGUAGE",
          error: `Language "${requestedLang}" is not supported yet. Supported languages: Gujarati, Hindi, English, Hinglish/Auto, Marathi, Tamil, Telugu, Bengali, Kannada, Punjabi, Malayalam.`,
        },
        { status: 400 }
      );
    }

    const status = getGeminiStatus();
    if (!status.configured) {
      return NextResponse.json(
        {
          errorCode: "MISSING_KEY",
          setupRequired: true,
          error: status.isPlaceholder
            ? "GEMINI_API_KEY in .env.local still contains the placeholder. Replace it with your genuine Google Gemini API key and restart the server."
            : "GEMINI_API_KEY is missing in .env.local.",
        },
        { status: 503 }
      );
    }

    const detection = detectLanguage(message, requestedLang);
    const result = await generateAssistantResponse({
      userMessage: message,
      history: body.history ?? [],
      userCategory: body.category ?? user?.category ?? "citizen",
      preferredLanguage: requestedLang,
      userLocation: body.location ?? user?.location ?? "Ahmedabad",
      moduleContext: body.moduleContext ?? "assistant",
      detection,
      liveWeather: null,
    });

    return NextResponse.json({
      provider: result.providerName,
      model: result.modelName,
      primaryModel: result.primaryModel,
      usedBackupModel: Boolean(result.usedBackupModel),
      reply: result.reply,
      detectedLanguage: result.detectedLanguage,
      ttsBcp47: result.ttsBcp47,
      pendingAction: result.pendingAction,
    });
  } catch (err) {
    const classified =
      err instanceof GeminiServiceError ? err : classifyGeminiError(err);
    return NextResponse.json(
      {
        errorCode: classified.code,
        error: classified.userFriendlyMessage,
        retryAfterSeconds: classified.retryAfterSeconds ?? null,
      },
      { status: classified.statusCode }
    );
  }
}
