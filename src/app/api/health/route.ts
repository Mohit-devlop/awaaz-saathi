import { NextRequest, NextResponse } from "next/server";
import { getActiveLLMConfig } from "@/lib/ai/llm-provider";
import { getServerSTTStatus } from "@/lib/ai/stt-provider";
import { getServerTTSStatus } from "@/lib/ai/tts-provider";
import {
  getDatabaseProviderName,
  isDatabaseConfiguredForRuntime,
  verifyDatabaseConnectivity,
} from "@/lib/db/database";
import { ProviderHealth } from "@/types";

export async function GET(req: NextRequest) {
  const llm = getActiveLLMConfig();
  const stt = getServerSTTStatus();
  const tts = getServerTTSStatus();
  const verifyDb = req.nextUrl.searchParams.get("verifyDb") === "true";

  const dbStatus = verifyDb
    ? await verifyDatabaseConnectivity()
    : {
        provider: getDatabaseProviderName(),
        ready: isDatabaseConfiguredForRuntime(),
      };

  const health: ProviderHealth = {
    database: {
      provider: dbStatus.provider,
      ready: dbStatus.ready,
    },
    llm,
    stt: {
      browserSupportedNote: "Web Speech API (Chrome / Edge / Android Chrome)",
      serverConfigured: stt.configured,
      serverProvider: stt.provider,
    },
    tts: {
      browserSupportedNote: "Browser SpeechSynthesis (Indian voice matching)",
      serverConfigured: tts.configured,
      serverProvider: tts.provider,
    },
    weather: {
      configured: true,
      provider: "open-meteo",
    },
    mandi: {
      configured: Boolean(process.env.DATA_GOV_API_KEY?.trim()),
      provider: process.env.DATA_GOV_API_KEY?.trim() ? "data.gov.in" : "unconfigured",
    },
  };

  return NextResponse.json({
    ...health,
    ...(dbStatus.error ? { databaseError: dbStatus.error } : {}),
  });
}
