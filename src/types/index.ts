export type UserCategory = "farmer" | "shopkeeper" | "senior" | "citizen";

export type LanguageCode =
  | "auto"
  | "hi"
  | "gu"
  | "en"
  | "mr"
  | "ta"
  | "te"
  | "bn"
  | "kn"
  | "pa"
  | "ml";

export type NoiseEnvironment = "quiet" | "market" | "village";

export type ModuleId = "assistant" | "farmer" | "business" | "yojana" | "daily";

export interface UserProfile {
  id: string;
  name: string;
  username?: string | null;
  email: string | null;
  phone: string | null;
  isGuest: boolean;
  category: UserCategory;
  preferredLanguage: LanguageCode;
  location: string;
  largeText: boolean;
  autoSpeak: boolean;
  continuousListening: boolean;
  noiseEnvironment: NoiseEnvironment;
  createdAt: string;
}

export interface PendingTransactionAction {
  type: "transaction";
  transactionType: "sale" | "expense" | "order";
  amount: number | null;
  item: string;
  customerName?: string;
  notes?: string;
  needsClarification: boolean;
  clarificationPrompt?: string;
}

export interface PendingReminderAction {
  type: "reminder";
  title: string;
  dueAt: string | null;
  category: "reminder" | "task";
  needsClarification: boolean;
  clarificationPrompt?: string;
}

export interface PendingWeatherAction {
  type: "weather";
  location: string;
}

export interface PendingSchemeAction {
  type: "scheme";
  query: string;
}

export type PendingAction =
  | PendingTransactionAction
  | PendingReminderAction
  | PendingWeatherAction
  | PendingSchemeAction;

export interface ChatMessage {
  id: string;
  conversationId: string;
  role: "user" | "assistant" | "system";
  content: string;
  detectedLanguage?: string;
  confidence?: number;
  moduleContext?: ModuleId;
  pendingAction?: PendingAction | null;
  actionConfirmed?: boolean;
  sourceLabel?: "Live AI" | "Live Weather API" | "Verified Official Data" | "Demo Simulation" | "Setup Required";
  isUnclearSpeech?: boolean;
  createdAt: string;
}

export interface ConversationSummary {
  id: string;
  title: string;
  moduleContext: ModuleId;
  updatedAt: string;
  messageCount: number;
}

export interface BusinessTransaction {
  id: string;
  userId: string;
  type: "sale" | "expense" | "order";
  amount: number;
  item: string;
  customerName: string | null;
  status: "completed" | "pending" | "cancelled";
  notes: string | null;
  confirmedByUser: boolean;
  createdAt: string;
}

export interface ReminderItem {
  id: string;
  userId: string;
  title: string;
  kind: "reminder" | "task";
  dueAt: string | null;
  completed: boolean;
  createdAt: string;
}

export interface GovScheme {
  id: string;
  name: string;
  shortName: string;
  ministry: string;
  category: "farmer" | "business" | "senior" | "health" | "housing" | "education" | "women";
  summary: string;
  eligibility: string[];
  documents: string[];
  applicationSteps: string[];
  officialUrl: string;
  helpline: string;
  verifiedSource: string;
  lastVerifiedNote: string;
}

export interface WeatherForecastDay {
  date: string;
  tempMax: number;
  tempMin: number;
  precipitationProb: number;
  windSpeedMax: number;
  weatherCode: number;
  condition: string;
}

export interface WeatherResult {
  configured: boolean;
  source: "open-meteo-live";
  locationName: string;
  adminRegion: string;
  latitude: number;
  longitude: number;
  current: {
    temperature: number;
    humidity: number;
    windSpeed: number;
    condition: string;
    weatherCode: number;
    observedAt: string;
  };
  daily: WeatherForecastDay[];
  farmingTip: string;
}

export interface MandiPriceRow {
  commodity: string;
  variety: string;
  market: string;
  district: string;
  state: string;
  minPrice: number;
  maxPrice: number;
  modalPrice: number;
  arrivalDate: string;
}

export interface MandiResult {
  configured: boolean;
  isDemoData: boolean;
  sourceLabel: string;
  setupMessage?: string;
  records: MandiPriceRow[];
}

export interface ProviderHealth {
  database: {
    provider: "sqlite" | "supabase" | "postgres";
    ready: boolean;
  };
  llm: {
    configured: boolean;
    provider: "gemini" | "openai" | "openai-compatible" | "none";
    model: string | null;
  };
  stt: {
    browserSupportedNote: string;
    serverConfigured: boolean;
    serverProvider: "openai-whisper" | "gemini-audio" | "none";
  };
  tts: {
    browserSupportedNote: string;
    serverConfigured: boolean;
    serverProvider: "elevenlabs" | "openai-tts" | "none";
  };
  weather: {
    configured: boolean;
    provider: "open-meteo";
  };
  mandi: {
    configured: boolean;
    provider: "data.gov.in" | "unconfigured";
  };
}

export interface DemoScenario {
  id: string;
  title: string;
  category: UserCategory;
  badge: string;
  languageLabel: string;
  speechLangCode: string;
  userTranscript: string;
  detectedLanguages: string[];
  intentSummary: string;
  assistantResponse: string;
  responseSpeechLang: string;
  pendingAction?: PendingAction;
  useLiveWeatherLocation?: string;
  relatedSchemeId?: string;
}
