import { AwaazSaathiApp } from "@/components/AwaazSaathiApp";
import { getActiveLLMConfig } from "@/lib/ai/llm-provider";
import { getServerSTTStatus } from "@/lib/ai/stt-provider";
import { getServerTTSStatus } from "@/lib/ai/tts-provider";
import { getCurrentUser } from "@/lib/auth/session";
import {
  getDatabaseProviderName,
  isDatabaseConfiguredForRuntime,
} from "@/lib/db/database";
import { ProviderHealth } from "@/types";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const user = await getCurrentUser();
  const llm = getActiveLLMConfig();
  const stt = getServerSTTStatus();
  const tts = getServerTTSStatus();

  const initialHealth: ProviderHealth = {
    database: {
      provider: getDatabaseProviderName(),
      ready: isDatabaseConfiguredForRuntime(),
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

  return <AwaazSaathiApp initialUser={user} initialHealth={initialHealth} />;
}
