"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  CalendarCheck,
  Check,
  CloudSun,
  Download,
  Edit3,
  Globe,
  History,
  Landmark,
  LogIn,
  Menu,
  MessageSquarePlus,
  Mic,
  MicOff,
  Moon,
  Send,
  Settings,
  ShieldCheck,
  Sparkles,
  Sprout,
  Store,
  Sun,
  Trash2,
  UserPlus,
  Volume2,
  VolumeX,
  WifiOff,
  X,
} from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";
import { BusinessModule } from "@/components/BusinessModule";
import { ConfirmationCard } from "@/components/ConfirmationCard";
import { DailyModule } from "@/components/DailyModule";
import { FarmerModule } from "@/components/FarmerModule";
import { OnboardingAuthModal } from "@/components/OnboardingAuthModal";
import { SettingsDrawer } from "@/components/SettingsDrawer";
import { VoiceWaveform } from "@/components/VoiceWaveform";
import { YojanaModule } from "@/components/YojanaModule";
import {
  CATEGORY_PROFILES,
  SUPPORTED_LANGUAGES,
  WELCOME_MESSAGE,
} from "@/lib/constants/languages";
import { useVoiceEngine } from "@/lib/voice/useVoiceEngine";
import {
  BusinessTransaction,
  ChatMessage,
  ConversationSummary,
  LanguageCode,
  ModuleId,
  ProviderHealth,
  ReminderItem,
  UserProfile,
  WeatherResult,
} from "@/types";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

const NAV_ITEMS: { id: ModuleId; label: string; icon: typeof Mic }[] = [
  { id: "assistant", label: "Voice Hub", icon: Mic },
  { id: "farmer", label: "Farmer Saathi", icon: Sprout },
  { id: "business", label: "Business Saathi", icon: Store },
  { id: "yojana", label: "Yojana Saathi", icon: Landmark },
  { id: "daily", label: "Daily Saathi", icon: CalendarCheck },
];

function inferSpeechLang(content: string, detectedLanguage?: string): string {
  if (/[\u0A80-\u0AFF]/.test(content)) return "gu-IN";
  if (/[\u0B80-\u0BFF]/.test(content)) return "ta-IN";
  if (/[\u0C00-\u0C7F]/.test(content)) return "te-IN";
  if (/[\u0980-\u09FF]/.test(content)) return "bn-IN";
  if (/[\u0C80-\u0CFF]/.test(content)) return "kn-IN";
  if (/[\u0A00-\u0A7F]/.test(content)) return "pa-IN";
  if (/[\u0D00-\u0D7F]/.test(content)) return "ml-IN";
  const lang = (detectedLanguage || "").toLowerCase();
  if (lang.includes("gujarati")) return "gu-IN";
  if (lang.includes("marathi")) return "mr-IN";
  if (lang.includes("tamil")) return "ta-IN";
  if (lang.includes("telugu")) return "te-IN";
  if (lang.includes("bengali")) return "bn-IN";
  if (lang.includes("english") && !lang.includes("hindi") && !lang.includes("hinglish")) {
    return "en-IN";
  }
  return "hi-IN";
}

const CACHE_KEYS = {
  user: "awaaz_cached_user",
  convs: "awaaz_cached_convs",
  tx: "awaaz_cached_tx",
  rem: "awaaz_cached_rem",
};

function readJsonCache<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function writeJsonCache(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore quota errors
  }
}

function clearUserCaches(): void {
  try {
    localStorage.removeItem(CACHE_KEYS.user);
    localStorage.removeItem(CACHE_KEYS.convs);
    localStorage.removeItem(CACHE_KEYS.tx);
    localStorage.removeItem(CACHE_KEYS.rem);
  } catch {
    // ignore
  }
}

export function AwaazSaathiApp({
  initialUser,
  initialHealth,
}: {
  initialUser: UserProfile | null;
  initialHealth: ProviderHealth;
}) {
  const [user, setUser] = useState<UserProfile | null>(initialUser);
  const [authModalMode, setAuthModalMode] = useState<
    "onboarding" | "login" | "register" | null
  >(null);
  const [health, setHealth] = useState<ProviderHealth>(initialHealth);
  const [activeModule, setActiveModule] = useState<ModuleId>("assistant");
  const [darkMode, setDarkMode] = useState(false);
  const [isOnline, setIsOnline] = useState(true);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  // Conversation state
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(
    null
  );
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [textInput, setTextInput] = useState("");
  const [reviewBeforeSend, setReviewBeforeSend] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [latestWeather, setLatestWeather] = useState<WeatherResult | null>(null);

  // Domain records
  const [transactions, setTransactions] = useState<BusinessTransaction[]>([]);
  const [reminders, setReminders] = useState<ReminderItem[]>([]);
  const [aiVerify, setAiVerify] = useState<{
    checked: boolean;
    verified: boolean;
    model?: string;
    message?: string;
    errorCode?: string | null;
  }>(() =>
    initialHealth.llm.configured
      ? {
          checked: true,
          verified: true,
          model: initialHealth.llm.model ?? undefined,
        }
      : { checked: false, verified: false }
  );
  const aiVerifyCheckedRef = useRef(false);
  const [backupModelNotice, setBackupModelNotice] = useState<string | null>(null);
  const [deferredInstallPrompt, setDeferredInstallPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalledApp, setIsInstalledApp] = useState(false);
  const [showInstallGuide, setShowInstallGuide] = useState(false);
  const isSendingRef = useRef(false);
  const guestBootstrapRef = useRef<Promise<UserProfile | null> | null>(null);

  const ensureGuestSession = useCallback(async (): Promise<UserProfile | null> => {
    if (guestBootstrapRef.current) return guestBootstrapRef.current;
    const reqPromise = fetch("/api/auth/guest", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { user?: UserProfile } | null) => {
        if (d?.user) {
          setUser(d.user);
          writeJsonCache(CACHE_KEYS.user, d.user);
          return d.user;
        }
        return null;
      })
      .catch(() => null)
      .finally(() => {
        guestBootstrapRef.current = null;
      });
    guestBootstrapRef.current = reqPromise;
    return reqPromise;
  }, []);

  const chatEndRef = useRef<HTMLDivElement | null>(null);

  // Instant local cache hydration + background session sync + theme + PWA setup
  useEffect(() => {
    const saved = localStorage.getItem("awaaz_theme");
    const prefersDark =
      saved === "dark" ||
      (!saved && window.matchMedia("(prefers-color-scheme: dark)").matches);
    setDarkMode(prefersDark);
    document.documentElement.classList.toggle("dark", prefersDark);

    const cachedUser = readJsonCache<UserProfile>(CACHE_KEYS.user);
    if (cachedUser?.id) {
      setUser(cachedUser);
      const cachedConvs = readJsonCache<ConversationSummary[]>(CACHE_KEYS.convs);
      const cachedTx = readJsonCache<BusinessTransaction[]>(CACHE_KEYS.tx);
      const cachedRem = readJsonCache<ReminderItem[]>(CACHE_KEYS.rem);
      if (cachedConvs) setConversations(cachedConvs);
      if (cachedTx) setTransactions(cachedTx);
      if (cachedRem) setReminders(cachedRem);
    }

    // Sync persistent cookie session in background; open directly like ChatGPT if no account yet
    let active = true;
    fetch("/api/auth/me")
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { user?: UserProfile | null } | null) => {
        if (!active || !data) return;
        if (data.user) {
          setUser(data.user);
          writeJsonCache(CACHE_KEYS.user, data.user);
        } else {
          clearUserCaches();
          ensureGuestSession();
        }
      })
      .catch(() => undefined);

    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    setIsOnline(navigator.onLine);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);

    const standalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      Boolean((window.navigator as Navigator & { standalone?: boolean }).standalone);
    setIsInstalledApp(standalone);

    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => undefined);
    }

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredInstallPrompt(e as BeforeInstallPromptEvent);
    };
    const onAppInstalled = () => {
      setIsInstalledApp(true);
      setDeferredInstallPrompt(null);
      setShowInstallGuide(false);
    };
    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    window.addEventListener("appinstalled", onAppInstalled);

    return () => {
      active = false;
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener("appinstalled", onAppInstalled);
    };
  }, [ensureGuestSession]);

  const handleInstallApp = async () => {
    if (deferredInstallPrompt) {
      await deferredInstallPrompt.prompt();
      const choice = await deferredInstallPrompt.userChoice.catch(() => null);
      if (choice?.outcome === "accepted") {
        setIsInstalledApp(true);
      }
      setDeferredInstallPrompt(null);
      return;
    }
    setShowInstallGuide((prev) => !prev);
  };

  const toggleTheme = () => {
    const next = !darkMode;
    setDarkMode(next);
    document.documentElement.classList.toggle("dark", next);
    localStorage.setItem("awaaz_theme", next ? "dark" : "light");
  };

  const userId = user?.id ?? null;

  const refreshData = useCallback(async () => {
    if (!userId) return;
    try {
      const [convRes, txRes, remRes, healthRes] = await Promise.all([
        fetch("/api/conversations"),
        fetch("/api/transactions"),
        fetch("/api/reminders"),
        fetch("/api/health"),
      ]);
      if (convRes.ok) {
        const cData = (await convRes.json()) as {
          conversations?: ConversationSummary[];
        };
        const nextConvs = cData.conversations ?? [];
        setConversations(nextConvs);
        writeJsonCache(CACHE_KEYS.convs, nextConvs);
      }
      if (txRes.ok) {
        const tData = (await txRes.json()) as {
          transactions?: BusinessTransaction[];
        };
        const nextTx = tData.transactions ?? [];
        setTransactions(nextTx);
        writeJsonCache(CACHE_KEYS.tx, nextTx);
      }
      if (remRes.ok) {
        const rData = (await remRes.json()) as { reminders?: ReminderItem[] };
        const nextRem = rData.reminders ?? [];
        setReminders(nextRem);
        writeJsonCache(CACHE_KEYS.rem, nextRem);
      }
      if (healthRes.ok) {
        const hData = (await healthRes.json()) as ProviderHealth;
        setHealth(hData);
        if (!aiVerifyCheckedRef.current) {
          aiVerifyCheckedRef.current = true;
          if (hData.llm.configured) {
            setAiVerify({
              checked: true,
              verified: true,
              model: hData.llm.model ?? undefined,
            });
          } else {
            setAiVerify({ checked: true, verified: false, errorCode: "MISSING_KEY" });
          }
        }
      }
    } catch {
      // Offline or transient error handled gracefully
    }
  }, [userId]);

  useEffect(() => {
    if (userId) {
      refreshData();
    }
  }, [userId, refreshData]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const loadConversation = async (id: string) => {
    try {
      const res = await fetch(`/api/conversations?id=${encodeURIComponent(id)}`);
      if (res.ok) {
        const data = (await res.json()) as { messages?: ChatMessage[] };
        setActiveConversationId(id);
        setMessages(data.messages ?? []);
        setActiveModule("assistant");
        setMobileMenuOpen(false);
      }
    } catch {
      setVoiceError("Could not load conversation history.");
    }
  };

  // Forward ref so voice engine can call sendMessage cleanly
  const sendMessageRef = useRef<
    (text: string, opts?: { isVoice?: boolean; confidence?: number }) => Promise<void>
  >(async () => {});

  const voice = useVoiceEngine({
    language: user?.preferredLanguage ?? "auto",
    noiseEnvironment: user?.noiseEnvironment ?? "quiet",
    speechRate: user?.category === "senior" ? 0.88 : 0.98,
    serverSttAvailable: health.stt.serverConfigured,
    onFinalTranscript: (transcript, confidence) => {
      const clean = transcript.trim();
      if (!clean) {
        setVoiceError(
          "Awaaz clear nahi aayi — kripya phir se microphone dabakar bolein."
        );
        return;
      }
      if (reviewBeforeSend) {
        setTextInput(clean);
        return;
      }
      sendMessageRef.current(clean, { isVoice: true, confidence });
    },
    onError: (msg) => setVoiceError(msg),
  });

  const sendMessage = useCallback(
    async (
      rawText: string,
      opts?: { isVoice?: boolean; confidence?: number }
    ) => {
      if (isSendingRef.current) return;
      const trimmed = rawText.trim();
      if (!trimmed && !opts?.isVoice) return;

      let activeUser = user;
      if (!activeUser) {
        activeUser = await ensureGuestSession();
        if (!activeUser) {
          setVoiceError("Starting your session, please try again in a moment.");
          return;
        }
      }

      isSendingRef.current = true;
      setVoiceError(null);
      setBackupModelNotice(null);
      setActiveModule("assistant");
      voice.setPhase("processing");

      try {
        const res = await fetch("/api/ai/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            message: trimmed,
            conversationId: activeConversationId ?? undefined,
            moduleContext: activeModule,
            preferredLanguage: activeUser.preferredLanguage,
            confidence: opts?.confidence,
            isVoiceInput: Boolean(opts?.isVoice),
          }),
        });

        const rawBody = await res.text();
        let data: {
          conversationId?: string;
          userMessage?: ChatMessage;
          assistantMessage?: ChatMessage;
          liveWeather?: WeatherResult | null;
          ttsBcp47?: string;
          backupModelNotice?: string | null;
          provider?: { model?: string };
          errorCode?: string;
          error?: string;
        } = {};
        if (rawBody) {
          try {
            data = JSON.parse(rawBody) as typeof data;
          } catch {
            data = { error: `Unexpected server response (${res.status}).` };
          }
        }

        if (!res.ok) {
          setVoiceError(data.error || "Could not get AI response.");
          voice.setPhase("idle");
          return;
        }

        if (!data.error && health.llm.configured) {
          setAiVerify({
            checked: true,
            verified: true,
            model: data.provider?.model || health.llm.model || undefined,
          });
        }

        if (data.backupModelNotice) {
          setBackupModelNotice(data.backupModelNotice);
        }

        if (data.error && data.errorCode && data.errorCode !== "MISSING_KEY") {
          setVoiceError(data.error);
          if (
            data.errorCode === "INVALID_KEY" ||
            data.errorCode === "PERMISSION_DENIED"
          ) {
            setAiVerify({
              checked: true,
              verified: false,
              errorCode: data.errorCode,
              message: data.error,
            });
          }
        }

        if (data.conversationId) {
          setActiveConversationId(data.conversationId);
        }
        if (data.liveWeather) {
          setLatestWeather(data.liveWeather);
        }

        const appended: ChatMessage[] = [];
        if (data.userMessage) appended.push(data.userMessage);
        if (data.assistantMessage) appended.push(data.assistantMessage);

        setMessages((prev) => [...prev, ...appended]);
        setTextInput("");
        await refreshData();

        if (activeUser.autoSpeak && data.assistantMessage) {
          voice.speakText(
            data.assistantMessage.content,
            data.ttsBcp47 || "hi-IN",
            () => {
              if (
                activeUser.continuousListening &&
                !data.assistantMessage?.isUnclearSpeech
              ) {
                setTimeout(() => {
                  voice.startListening();
                }, 450);
              }
            }
          );
        } else {
          voice.setPhase("idle");
        }
      } catch {
        setVoiceError("Network error while contacting Awaaz Saathi.");
        voice.setPhase("idle");
      } finally {
        isSendingRef.current = false;
      }
    },
    [activeConversationId, activeModule, ensureGuestSession, health.llm.configured, health.llm.model, refreshData, user, voice]
  );

  sendMessageRef.current = sendMessage;

  const handleUpdateProfile = async (updates: Partial<UserProfile>) => {
    if (!user) {
      await ensureGuestSession();
    }
    const res = await fetch("/api/auth/me", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(updates),
    });
    if (res.ok) {
      const data = (await res.json()) as { user: UserProfile };
      setUser(data.user);
      writeJsonCache(CACHE_KEYS.user, data.user);
    }
  };

  const handleClearHistory = async () => {
    await fetch("/api/conversations", { method: "DELETE" });
    setMessages([]);
    setActiveConversationId(null);
    setConversations([]);
    writeJsonCache(CACHE_KEYS.convs, []);
  };

  const handleLogout = async () => {
    voice.stopSpeaking();
    clearUserCaches();
    await fetch("/api/auth/logout", { method: "POST" }).catch(() => undefined);
    setUser(null);
    setMessages([]);
    setConversations([]);
    setTransactions([]);
    setReminders([]);
    setLatestWeather(null);
    setVoiceError(null);
    setBackupModelNotice(null);
    setActiveConversationId(null);
    aiVerifyCheckedRef.current = false;
    setAiVerify(
      health.llm.configured
        ? { checked: true, verified: true, model: health.llm.model ?? undefined }
        : { checked: false, verified: false }
    );
    setSettingsOpen(false);
    setAuthModalMode("login");
  };

  const categoryProfile = user
    ? CATEGORY_PROFILES[user.category]
    : CATEGORY_PROFILES.citizen;

  const fontScaleClass = user?.largeText ? "text-base sm:text-lg" : "text-sm";

  return (
    <div
      className={`min-h-screen bg-transparent text-slate-900 dark:text-slate-100 ${fontScaleClass}`}
    >
      {authModalMode && (
        <OnboardingAuthModal
          initialMode={authModalMode}
          onClose={() => {
            setAuthModalMode(null);
            if (!user) {
              ensureGuestSession();
            }
          }}
          onAuthenticated={(u) => {
            setUser(u);
            writeJsonCache(CACHE_KEYS.user, u);
            setAuthModalMode(null);
          }}
        />
      )}

      {user && (
        <SettingsDrawer
          open={settingsOpen}
          onClose={() => setSettingsOpen(false)}
          user={user}
          onUpdateProfile={handleUpdateProfile}
          onClearHistory={handleClearHistory}
          onLogout={handleLogout}
        />
      )}

      {/* Top Navigation Header */}
      <header className="sticky top-0 z-30 border-b border-slate-200/80 glass-panel dark:border-white/10 no-print">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 px-3 py-2.5 sm:gap-3 sm:px-6 sm:py-3">
          <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-600 hover:bg-slate-100 lg:hidden dark:text-slate-300 dark:hover:bg-white/10"
              aria-label="Toggle navigation menu"
            >
              {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
            <BrandLogo />
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-3">
            {!isOnline && (
              <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/15 px-2.5 py-1 text-[11px] font-bold text-rose-600 dark:text-rose-300">
                <WifiOff className="h-3.5 w-3.5" /> Offline
              </span>
            )}

            {/* Language Selector */}
            <div className="hidden items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 sm:flex dark:border-white/10 dark:bg-[#12101E]">
              <Globe className="h-4 w-4 text-violet-600 dark:text-cyan-400" />
              <select
                aria-label="Select spoken language"
                value={user?.preferredLanguage ?? "auto"}
                onChange={(e) =>
                  handleUpdateProfile({
                    preferredLanguage: e.target.value as LanguageCode,
                  })
                }
                className="bg-transparent text-xs font-semibold text-slate-800 focus:outline-none dark:text-slate-100"
              >
                {SUPPORTED_LANGUAGES.map((lang) => (
                  <option
                    key={lang.code}
                    value={lang.code}
                    className="bg-white text-slate-900 dark:bg-[#12101E] dark:text-white"
                  >
                    {lang.nativeName} ({lang.code.toUpperCase()})
                  </option>
                ))}
              </select>
            </div>

            {/* Mic Permission Badge */}
            <span
              title="Microphone privacy status"
              className={`hidden md:inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold ${
                voice.permission === "granted"
                  ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                  : voice.permission === "denied"
                  ? "bg-rose-500/15 text-rose-700 dark:text-rose-300"
                  : "bg-slate-200/70 text-slate-600 dark:bg-white/10 dark:text-slate-300"
              }`}
            >
              {voice.permission === "denied" ? (
                <MicOff className="h-3 w-3" />
              ) : (
                <ShieldCheck className="h-3 w-3" />
              )}
              Mic: {voice.permission === "granted" ? "Ready" : voice.permission}
            </span>

            {/* Install / Download Chrome App */}
            {!isInstalledApp && (
              <button
                type="button"
                onClick={handleInstallApp}
                title="Download / Install Awaaz Saathi App from Chrome"
                className="inline-flex items-center gap-1.5 rounded-xl border border-violet-300 bg-violet-50 px-2.5 py-2 text-xs font-semibold text-violet-700 hover:bg-violet-100 dark:border-cyan-400/35 dark:bg-violet-500/15 dark:text-cyan-300 dark:hover:bg-violet-500/25"
              >
                <Download className="h-4 w-4" />
                <span className="hidden sm:inline">
                  {deferredInstallPrompt ? "Install App" : "Download App"}
                </span>
              </button>
            )}

            {/* Dark/Light toggle */}
            <button
              type="button"
              onClick={toggleTheme}
              className="rounded-xl border border-slate-200 bg-white p-2 text-slate-600 hover:bg-slate-100 dark:border-white/10 dark:bg-[#12101E] dark:text-slate-200"
              aria-label="Toggle dark or light theme"
            >
              {darkMode ? <Sun className="h-4 w-4 text-cyan-300" /> : <Moon className="h-4 w-4 text-violet-600" />}
            </button>

            {/* Sign In / Register (when guest) + Profile & Settings */}
            {(!user || user.isGuest) && (
              <>
                <button
                  type="button"
                  onClick={() => setAuthModalMode("login")}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-white/15 dark:bg-[#12101E] dark:text-slate-100 dark:hover:bg-white/10"
                >
                  <LogIn className="h-3.5 w-3.5" />
                  <span>Sign In</span>
                </button>
                <button
                  type="button"
                  onClick={() => setAuthModalMode("register")}
                  className="hidden sm:inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-violet-600 to-cyan-600 px-3 py-2 text-xs font-semibold text-white shadow-xs hover:brightness-110"
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  <span>Create Account</span>
                </button>
              </>
            )}

            <button
              type="button"
              onClick={() => (user ? setSettingsOpen(true) : setAuthModalMode("onboarding"))}
              className={`inline-flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold shadow-xs transition ${
                user && !user.isGuest
                  ? "bg-gradient-to-r from-violet-600 to-cyan-600 text-white hover:brightness-110"
                  : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-white/10 dark:bg-[#12101E] dark:text-slate-200"
              }`}
            >
              <Settings className="h-4 w-4" />
              <span className="hidden sm:inline">
                {user && !user.isGuest
                  ? user.username
                    ? `@${user.username}`
                    : user.name
                  : "Settings"}
              </span>
            </button>
          </div>
        </div>

        {showInstallGuide && !isInstalledApp && (
          <div className="border-t border-slate-200/80 bg-violet-50/90 px-4 py-2.5 text-xs text-slate-800 dark:border-white/10 dark:bg-[#12101E] dark:text-slate-200">
            <div className="mx-auto flex max-w-7xl items-center justify-between gap-3">
              <span>
                <strong>Chrome App Download / Install:</strong> Tap Chrome menu (<strong>⋮</strong>) or the install icon in the address bar → choose{" "}
                <strong>&ldquo;Install Awaaz Saathi&rdquo;</strong> / <strong>&ldquo;Add to Home screen&rdquo;</strong> (on iPhone Safari: Share → Add to Home Screen).
              </span>
              <button
                type="button"
                onClick={() => setShowInstallGuide(false)}
                className="shrink-0 rounded-lg p-1 text-slate-500 hover:bg-black/5 dark:text-slate-300"
                aria-label="Close install instructions"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}
      </header>

      {/* Main Layout */}
      <div className="mx-auto grid max-w-7xl grid-cols-1 gap-4 px-3 py-4 pb-24 sm:gap-6 sm:px-6 sm:py-6 lg:grid-cols-12 lg:pb-6">
        {/* Sidebar: Modules + Recent Conversations */}
        <aside
          className={`${
            mobileMenuOpen ? "block" : "hidden"
          } lg:block lg:col-span-3 space-y-5 no-print`}
        >
          {/* Module Navigation */}
          <nav className="rounded-3xl border border-slate-200/80 bg-white p-3 shadow-sm dark:border-white/10 dark:bg-[#12101E]">
            <div className="px-3 py-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Awaaz Saathi Modules
            </div>
            <div className="mt-1 space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeModule === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveModule(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`flex w-full items-center gap-3 rounded-2xl px-3.5 py-2.5 text-left text-xs font-semibold transition ${
                      active
                        ? "bg-gradient-to-r from-violet-600 via-fuchsia-600 to-cyan-600 text-white shadow-sm shadow-violet-950/20"
                        : "text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-white/5"
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>
          </nav>

          {/* Recent Conversation History */}
          <div className="rounded-3xl border border-slate-200 bg-white p-4 shadow-sm dark:border-white/10 dark:bg-[#12101E]">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-200">
                <History className="h-4 w-4 text-violet-600 dark:text-cyan-400" />
                Recent Conversations
              </span>
              <button
                type="button"
                onClick={() => {
                  setActiveConversationId(null);
                  setMessages([]);
                  setActiveModule("assistant");
                }}
                className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-200 dark:bg-white/10 dark:text-slate-200"
              >
                <MessageSquarePlus className="h-3.5 w-3.5" /> New
              </button>
            </div>

            {conversations.length === 0 ? (
              <p className="mt-3 text-xs text-slate-400">
                Your voice and text conversations will appear here.
              </p>
            ) : (
              <div className="mt-3 max-h-64 space-y-1.5 overflow-y-auto pr-1">
                {conversations.map((conv) => (
                  <div
                    key={conv.id}
                    className={`group flex items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-xs transition ${
                      activeConversationId === conv.id
                        ? "bg-violet-50 text-violet-800 dark:bg-violet-500/15 dark:text-cyan-200"
                        : "hover:bg-slate-100 dark:hover:bg-white/5"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => loadConversation(conv.id)}
                      className="min-w-0 flex-1 truncate text-left font-medium"
                    >
                      {conv.title}
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await fetch(
                          `/api/conversations?id=${encodeURIComponent(conv.id)}`,
                          { method: "DELETE" }
                        );
                        if (activeConversationId === conv.id) {
                          setActiveConversationId(null);
                          setMessages([]);
                        }
                        await refreshData();
                      }}
                      className="p-1.5 opacity-75 sm:opacity-0 sm:group-hover:opacity-100 text-slate-400 hover:text-red-500"
                      aria-label="Delete conversation"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Active Category Badge */}
          {user && (
            <div className="hero-aurora rounded-3xl border border-violet-400/20 p-4 text-white shadow-md">
              <div className="text-[10px] font-bold uppercase tracking-wider text-cyan-300">
                Active Mode • {categoryProfile.hindiLabel}
              </div>
              <div className="mt-1 text-sm font-bold">
                {categoryProfile.label} Experience
              </div>
              <p className="mt-1 text-[11px] text-slate-300">
                Location: {user.location} • Noise: {user.noiseEnvironment}
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setSettingsOpen(true)}
                  className="rounded-xl bg-white/10 px-3 py-1.5 text-[11px] font-semibold hover:bg-white/20"
                >
                  Switch Category / Language
                </button>
                {user.isGuest && (
                  <button
                    type="button"
                    onClick={() => setAuthModalMode("register")}
                    className="rounded-xl bg-gradient-to-r from-violet-500 to-cyan-500 px-3 py-1.5 text-[11px] font-semibold text-white hover:brightness-110"
                  >
                    Create Account
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Developer Credit Card */}
          <div className="flex items-center gap-3 rounded-3xl border border-slate-200 bg-white p-3.5 shadow-sm dark:border-violet-400/15 dark:bg-[#12101E]">
            <img
              src="/mohit-sadhu.jpg"
              alt="Mohit Sadhu"
              className="h-12 w-12 shrink-0 rounded-full object-cover object-top ring-2 ring-cyan-400/80"
            />
            <div className="min-w-0">
              <div className="text-[10px] font-bold uppercase tracking-wider text-violet-600 dark:text-cyan-400">
                Developed by
              </div>
              <div className="truncate text-sm font-bold text-slate-900 dark:text-white">
                Mohit Sadhu
              </div>
              <div className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                Creator • Awaaz Saathi
              </div>
            </div>
          </div>
        </aside>

        {/* Main Workspace */}
        <main className="lg:col-span-9 space-y-6">
          {/* Real AI Status or Honest Setup Warning */}
          {health.llm.configured && aiVerify.checked && aiVerify.verified ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-emerald-300/60 bg-emerald-50/80 px-4 py-2.5 text-xs text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200 no-print">
              <div className="flex items-center gap-2 font-semibold">
                <span className="h-2.5 w-2.5 rounded-full bg-emerald-500 animate-pulse" />
                <span>
                  Real AI Connected •{" "}
                  {health.llm.provider === "gemini"
                    ? `Google Gemini (${aiVerify.model || health.llm.model})`
                    : `${health.llm.provider} (${health.llm.model})`}
                </span>
              </div>
              <span className="text-[11px] text-emerald-700 dark:text-emerald-300">
                Multilingual Voice & Text Active
              </span>
            </div>
          ) : (
            <div className="rounded-3xl border border-amber-300/80 bg-amber-50/90 p-4 text-xs text-amber-950 shadow-xs dark:border-amber-500/35 dark:bg-amber-500/10 dark:text-amber-100 no-print">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                  <div>
                    {health.llm.configured && aiVerify.checked && !aiVerify.verified ? (
                      <>
                        <span className="font-bold">
                          Gemini AI Verification Failed ({aiVerify.errorCode || "CHECK_KEY"}):{" "}
                        </span>
                        {aiVerify.message ||
                          "Please verify your GEMINI_API_KEY in .env.local and restart the server."}
                      </>
                    ) : health.llm.configured && !aiVerify.checked ? (
                      <>
                        <span className="font-bold">Verifying Real AI connection... </span>
                        Checking live Google Gemini API connectivity.
                      </>
                    ) : (
                      <>
                        <span className="font-bold">
                          LLM API Key Not Configured (Honest Mode):{" "}
                        </span>
                        Live Open-Meteo Weather, Business Ledger, Reminders, Auth, and Official Yojana Search are live right now. To enable live conversational AI replies, add{" "}
                        <code className="rounded bg-black/10 px-1 py-0.5 font-mono">
                          GEMINI_API_KEY
                        </code>{" "}
                        in <code className="font-mono">.env.local</code>.
                      </>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeModule === "assistant" && (
            <>
              {/* Hero Voice Interaction Hub */}
              <section className="hero-aurora relative overflow-hidden rounded-3xl border border-violet-400/25 p-4 text-white shadow-xl shadow-violet-950/30 sm:p-8">
                <div className="pointer-events-none absolute -right-20 -top-20 h-64 w-64 rounded-full bg-violet-500/25 blur-3xl" />
                <div className="pointer-events-none absolute -bottom-20 -left-20 h-64 w-64 rounded-full bg-cyan-500/25 blur-3xl" />

                <div className="relative flex flex-col items-center text-center">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-cyan-400/30 bg-white/10 px-3 py-1 text-[10px] font-semibold text-cyan-200 backdrop-blur-xs sm:text-[11px]">
                    <Sparkles className="h-3.5 w-3.5 shrink-0 text-cyan-300" />
                    <span className="truncate">Multilingual Voice AI • Hindi • Gujarati • English & More</span>
                  </span>

                  <h1 className="mt-3 text-xl font-bold tracking-tight sm:mt-4 sm:text-3xl">
                    {WELCOME_MESSAGE}
                  </h1>
                  <p className="mt-1 max-w-xl text-xs text-slate-300 sm:mt-1.5 sm:text-sm">
                    Tap the microphone and speak naturally — mix Hindi, Gujarati, and English in the same sentence.
                  </p>

                  {/* Quick Spoken Language Pills inside Voice Hub (horizontal swipe on mobile) */}
                  <div className="mt-3 flex w-full items-center gap-1.5 overflow-x-auto no-scrollbar pb-1 sm:mt-4 sm:flex-wrap sm:justify-center">
                    {(
                      [
                        { code: "auto", label: "Auto (Multilingual)" },
                        { code: "hi", label: "हिन्दी" },
                        { code: "gu", label: "ગુજરાતી" },
                        { code: "en", label: "English (IN)" },
                        { code: "mr", label: "मराठी" },
                        { code: "ta", label: "தமிழ்" },
                        { code: "te", label: "తెలుగు" },
                        { code: "bn", label: "বাংলা" },
                        { code: "kn", label: "ಕನ್ನಡ" },
                        { code: "pa", label: "ਪੰਜਾਬੀ" },
                        { code: "ml", label: "മലയാളം" },
                      ] as { code: LanguageCode; label: string }[]
                    ).map((langBtn) => {
                      const active =
                        (user?.preferredLanguage ?? "auto") === langBtn.code;
                      return (
                        <button
                          key={langBtn.code}
                          type="button"
                          onClick={() =>
                            handleUpdateProfile({ preferredLanguage: langBtn.code })
                          }
                          className={`shrink-0 rounded-full px-3 py-1.5 text-[11px] font-semibold transition ${
                            active
                              ? "bg-gradient-to-r from-violet-500 to-cyan-500 text-white shadow-sm"
                              : "bg-white/10 text-slate-200 hover:bg-white/20"
                          }`}
                        >
                          {langBtn.label}
                        </button>
                      );
                    })}
                  </div>

                  {/* Prominent Animated Microphone Button */}
                  <div className="relative mt-6 flex flex-col items-center">
                    {voice.phase === "listening" && (
                      <span className="mic-pulse-ring absolute inset-0 rounded-full bg-cyan-400/45" />
                    )}
                    <button
                      type="button"
                      onClick={voice.startListening}
                      aria-label={
                        voice.phase === "listening"
                          ? "Stop listening"
                          : "Start speaking to Awaaz Saathi"
                      }
                      className={`relative z-10 flex h-24 w-24 items-center justify-center rounded-full shadow-2xl transition-transform duration-200 active:scale-95 sm:h-28 sm:w-28 ${
                        voice.phase === "listening"
                          ? "bg-gradient-to-br from-fuchsia-500 via-rose-500 to-violet-600 ring-4 ring-fuchsia-300/45"
                          : voice.phase === "speaking"
                          ? "bg-gradient-to-br from-teal-400 to-cyan-600 ring-4 ring-cyan-300/35"
                          : "bg-gradient-to-br from-violet-600 via-fuchsia-500 to-cyan-500 hover:scale-105 ring-4 ring-cyan-300/25"
                      }`}
                    >
                      <Mic className="h-10 w-10 text-white sm:h-12 sm:w-12" />
                    </button>

                    <div className="mt-4 text-xs font-bold uppercase tracking-widest text-cyan-300">
                      {voice.phase === "requesting_permission"
                        ? "Requesting Microphone Access..."
                        : voice.phase === "listening"
                        ? `Listening (${voice.activeSpeechLang}) — Tap to Send Now`
                        : voice.phase === "processing"
                        ? "Understanding Your Request..."
                        : voice.phase === "speaking"
                        ? "Speaking Reply..."
                        : "Tap Microphone to Speak"}
                    </div>

                    {voice.phase === "listening" && (
                      <div className="mt-1.5 text-[11px] font-medium text-emerald-300">
                        {voice.micSignalActive
                          ? "● Microphone audio detected — keep speaking naturally"
                          : "○ Listening for voice input — speak near your microphone"}
                      </div>
                    )}
                  </div>

                  {/* Live Voice Waveform */}
                  <div className="mt-3 w-full max-w-md rounded-2xl border border-white/10 bg-white/5 py-1">
                    <VoiceWaveform levels={voice.waveformLevels} phase={voice.phase} />
                  </div>

                  {/* Live Interim Transcript */}
                  {voice.interimTranscript && (
                    <div className="mt-3 max-w-xl rounded-2xl border border-cyan-400/35 bg-black/30 px-4 py-2.5 text-sm text-cyan-100">
                      &ldquo;{voice.interimTranscript}&rdquo;
                    </div>
                  )}

                  {/* Noise & Transcript Review Controls */}
                  <div className="mt-4 flex flex-wrap items-center justify-center gap-3 text-[11px] text-slate-300">
                    <label className="flex cursor-pointer items-center gap-1.5 rounded-xl bg-white/10 px-3 py-1.5">
                      <input
                        type="checkbox"
                        checked={reviewBeforeSend}
                        onChange={(e) => setReviewBeforeSend(e.target.checked)}
                        className="accent-cyan-400"
                      />
                      Review / edit speech before sending (Noisy places)
                    </label>

                    {voice.phase === "speaking" && (
                      <button
                        type="button"
                        onClick={voice.stopSpeaking}
                        className="inline-flex items-center gap-1 rounded-xl bg-rose-500/20 px-3 py-1.5 font-semibold text-rose-200 hover:bg-rose-500/30"
                      >
                        <VolumeX className="h-3.5 w-3.5" /> Stop Audio
                      </button>
                    )}

                    <select
                      aria-label="Mobile language selector"
                      value={user?.preferredLanguage ?? "auto"}
                      onChange={(e) =>
                        handleUpdateProfile({
                          preferredLanguage: e.target.value as LanguageCode,
                        })
                      }
                      className="sm:hidden rounded-xl bg-white/10 px-2.5 py-1.5 text-xs text-white"
                    >
                      {SUPPORTED_LANGUAGES.map((l) => (
                        <option key={l.code} value={l.code} className="text-slate-900">
                          {l.nativeName}
                        </option>
                      ))}
                    </select>
                  </div>

                  {voiceError && (
                    <div className="mt-3 max-w-xl rounded-xl border border-rose-400/40 bg-rose-500/20 px-4 py-2 text-xs text-rose-100">
                      {voiceError}
                    </div>
                  )}
                </div>
              </section>

              {/* Quick-Access Feature Cards + Personalized Prompts */}
              <section className="grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-4">
                <button
                  type="button"
                  onClick={() => setActiveModule("farmer")}
                  className="rounded-2xl border border-slate-200 bg-white p-3.5 text-left shadow-xs transition hover:border-emerald-400 sm:p-4 dark:border-white/10 dark:bg-[#12101E]"
                >
                  <CloudSun className="h-5 w-5 text-emerald-500" />
                  <div className="mt-2 text-xs font-bold sm:text-sm">Farmer Saathi</div>
                  <p className="mt-0.5 text-[11px] text-slate-500 sm:text-xs dark:text-slate-400">
                    Live weather, crop tips & mandi
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveModule("business")}
                  className="rounded-2xl border border-slate-200 bg-white p-3.5 text-left shadow-xs transition hover:border-violet-400 sm:p-4 dark:border-white/10 dark:bg-[#12101E]"
                >
                  <Store className="h-5 w-5 text-violet-500 dark:text-violet-400" />
                  <div className="mt-2 text-xs font-bold sm:text-sm">Business Saathi</div>
                  <p className="mt-0.5 text-[11px] text-slate-500 sm:text-xs dark:text-slate-400">
                    Voice sales, expenses & orders
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveModule("yojana")}
                  className="rounded-2xl border border-slate-200 bg-white p-3.5 text-left shadow-xs transition hover:border-cyan-400 sm:p-4 dark:border-white/10 dark:bg-[#12101E]"
                >
                  <Landmark className="h-5 w-5 text-cyan-600 dark:text-cyan-400" />
                  <div className="mt-2 text-xs font-bold sm:text-sm">Yojana Saathi</div>
                  <p className="mt-0.5 text-[11px] text-slate-500 sm:text-xs dark:text-slate-400">
                    Govt schemes & official links
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveModule("daily")}
                  className="rounded-2xl border border-slate-200 bg-white p-3.5 text-left shadow-xs transition hover:border-fuchsia-400 sm:p-4 dark:border-white/10 dark:bg-[#12101E]"
                >
                  <CalendarCheck className="h-5 w-5 text-fuchsia-500 dark:text-fuchsia-400" />
                  <div className="mt-2 text-xs font-bold sm:text-sm">Daily Saathi</div>
                  <p className="mt-0.5 text-[11px] text-slate-500 sm:text-xs dark:text-slate-400">
                    Reminders, tasks & simple Q&A
                  </p>
                </button>
              </section>

              {/* Conversation Thread */}
              <section className="rounded-3xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5 dark:border-white/10 dark:bg-[#12101E]">
                <div className="flex flex-col gap-2 border-b border-slate-200 pb-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between dark:border-white/10">
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                    Conversation
                  </h2>
                  <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5 sm:flex-wrap">
                    {categoryProfile.quickPrompts.map((qp) => (
                      <button
                        key={qp.label}
                        type="button"
                        onClick={() => sendMessage(qp.prompt)}
                        className="shrink-0 rounded-full bg-slate-100 px-3 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-violet-100 hover:text-violet-800 dark:bg-white/10 dark:text-slate-200 dark:hover:bg-violet-500/20"
                      >
                        {qp.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="mt-4 max-h-[52vh] space-y-3 overflow-y-auto pr-1 sm:max-h-[420px] sm:space-y-4">
                  {messages.length === 0 ? (
                    <div className="rounded-2xl bg-slate-50 p-6 text-center dark:bg-[#0C0A18]">
                      <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                        {WELCOME_MESSAGE}
                      </p>
                      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                        Click a quick prompt above, tap the microphone, or type below in any Indian language.
                      </p>
                    </div>
                  ) : (
                    messages.map((msg) => {
                      const isUser = msg.role === "user";
                      return (
                        <div
                          key={msg.id}
                          className={`flex flex-col ${
                            isUser ? "items-end" : "items-start"
                          }`}
                        >
                          <div
                            className={`max-w-[88%] rounded-2xl px-4 py-3 sm:max-w-[78%] ${
                              isUser
                                ? "bg-gradient-to-r from-violet-600 to-cyan-600 text-white"
                                : "border border-slate-200 bg-slate-50 text-slate-900 dark:border-white/10 dark:bg-[#0C0A18] dark:text-slate-100"
                            }`}
                          >
                            <div className="mb-1 flex flex-wrap items-center gap-2 text-[10px] opacity-80">
                              <span className="font-bold uppercase">
                                {isUser ? "You" : "Awaaz Saathi"}
                              </span>
                              {msg.detectedLanguage && (
                                <span className="rounded-full bg-black/15 px-2 py-0.5 dark:bg-white/10">
                                  {msg.detectedLanguage}
                                </span>
                              )}
                              {msg.sourceLabel && !isUser && (
                                <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 font-semibold text-emerald-700 dark:text-emerald-300">
                                  {msg.sourceLabel}
                                </span>
                              )}
                            </div>

                            <p className="whitespace-pre-wrap leading-relaxed">
                              {msg.content}
                            </p>

                            <div className="mt-2 flex flex-wrap items-center gap-2">
                              {isUser && (
                                <button
                                  type="button"
                                  onClick={() => setTextInput(msg.content)}
                                  className="inline-flex items-center gap-1 text-[11px] text-cyan-100 hover:underline"
                                >
                                  <Edit3 className="h-3 w-3" /> Edit & Resend
                                </button>
                              )}
                              {!isUser && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    voice.speakText(
                                      msg.content,
                                      inferSpeechLang(msg.content, msg.detectedLanguage)
                                    )
                                  }
                                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 hover:underline dark:text-emerald-400"
                                >
                                  <Volume2 className="h-3.5 w-3.5" /> Listen
                                </button>
                              )}
                            </div>

                            {!isUser && msg.pendingAction && (
                              <ConfirmationCard
                                action={msg.pendingAction}
                                confirmed={msg.actionConfirmed}
                                messageId={msg.id}
                                onSaved={async (summary) => {
                                  await refreshData();
                                  setMessages((prev) => [
                                    ...prev,
                                    {
                                      id: `local-${Date.now()}`,
                                      conversationId: msg.conversationId,
                                      role: "assistant",
                                      content: `Confirmed: ${summary}`,
                                      sourceLabel: "Live AI",
                                      createdAt: new Date().toISOString(),
                                    },
                                  ]);
                                }}
                              />
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                  {voice.phase === "processing" && (
                    <div className="flex items-start">
                      <div className="flex items-center gap-2.5 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs font-medium text-slate-600 dark:border-white/10 dark:bg-[#0C0A18] dark:text-slate-300">
                        <span className="h-2.5 w-2.5 rounded-full bg-violet-500 animate-ping" />
                        <span>Awaaz Saathi is thinking...</span>
                      </div>
                    </div>
                  )}
                  <div ref={chatEndRef} />
                </div>

                {backupModelNotice && (
                  <div className="mt-3 rounded-xl border border-sky-200 bg-sky-50/70 px-3.5 py-2 text-[11px] font-medium text-sky-900 dark:border-sky-500/25 dark:bg-sky-500/10 dark:text-sky-200">
                    {backupModelNotice}
                  </div>
                )}

                {/* Live Weather Mini-Card when triggered in chat */}
                {latestWeather && (
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-sky-200 bg-sky-50/70 px-4 py-3 text-xs dark:border-sky-500/25 dark:bg-sky-500/10">
                    <div>
                      <span className="font-bold text-sky-900 dark:text-sky-200">
                        Live Weather ({latestWeather.locationName}):{" "}
                      </span>
                      <span>
                        {latestWeather.current.temperature}°C, {latestWeather.current.condition}, Humidity {latestWeather.current.humidity}%
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveModule("farmer")}
                      className="font-bold text-sky-700 underline dark:text-sky-300"
                    >
                      View 5-Day Forecast
                    </button>
                  </div>
                )}

                {/* Live Voice / Error Status right above chat input bar */}
                {voiceError && (
                  <div className="mt-3 flex items-center justify-between gap-2 rounded-2xl border border-rose-300/70 bg-rose-50/80 px-3.5 py-2 text-xs text-rose-800 dark:border-rose-500/35 dark:bg-rose-500/15 dark:text-rose-200">
                    <span className="min-w-0 flex-1">{voiceError}</span>
                    <button
                      type="button"
                      onClick={() => setVoiceError(null)}
                      className="shrink-0 rounded-lg p-1 hover:bg-black/5"
                      aria-label="Dismiss voice error"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}

                {/* WhatsApp / ChatGPT-Style Voice & Text Composer */}
                <div className="mt-4">
                  {voice.phase === "listening" ? (
                    <div className="flex items-center gap-2 rounded-3xl border border-violet-400/70 bg-gradient-to-r from-violet-50 to-cyan-50/70 p-1.5 shadow-sm dark:border-cyan-400/40 dark:from-[#1B1438] dark:to-[#0C1E2E]">
                      <button
                        type="button"
                        onClick={voice.cancelListening}
                        title="Cancel voice recording"
                        aria-label="Cancel voice recording"
                        className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white text-rose-600 shadow-xs transition hover:bg-rose-50 active:scale-95 dark:bg-white/10 dark:text-rose-300"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>

                      <div className="flex min-w-0 flex-1 items-center gap-2.5 px-1">
                        <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-rose-500 animate-ping" />
                        <span className="shrink-0 font-mono text-xs font-bold text-slate-800 dark:text-cyan-200">
                          {Math.floor(voice.recordingSeconds / 60)}:
                          {String(voice.recordingSeconds % 60).padStart(2, "0")}
                        </span>
                        <div className="flex h-6 shrink-0 items-center gap-0.5" aria-hidden="true">
                          {voice.waveformLevels.slice(0, 12).map((lvl, idx) => (
                            <span
                              key={idx}
                              style={{ height: `${Math.max(22, Math.round(lvl * 100))}%` }}
                              className="w-1 rounded-full bg-violet-600 transition-all duration-75 dark:bg-cyan-400"
                            />
                          ))}
                        </div>
                        <span className="min-w-0 flex-1 truncate text-xs font-medium text-slate-700 dark:text-slate-200">
                          {voice.interimTranscript
                            ? voice.interimTranscript
                            : `Listening (${voice.activeSpeechLang})...`}
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={voice.stopListening}
                        title="Send voice message"
                        aria-label="Send voice message"
                        className="inline-flex h-11 shrink-0 items-center gap-1.5 rounded-full bg-gradient-to-r from-violet-600 to-cyan-500 px-4 text-xs font-semibold text-white shadow-sm transition hover:brightness-110 active:scale-95"
                      >
                        <Send className="h-4 w-4" />
                        <span>Send</span>
                      </button>
                    </div>
                  ) : voice.phase === "speaking" ? (
                    <div className="flex items-center justify-between gap-2 rounded-3xl border border-cyan-400/60 bg-cyan-50/80 p-1.5 shadow-sm dark:border-cyan-500/35 dark:bg-cyan-500/10">
                      <div className="flex min-w-0 flex-1 items-center gap-2.5 px-3">
                        <Volume2 className="h-4 w-4 shrink-0 text-cyan-600 animate-pulse dark:text-cyan-300" />
                        <span className="truncate text-xs font-semibold text-cyan-900 dark:text-cyan-200">
                          Awaaz Saathi bol raha hai...
                        </span>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          onClick={voice.stopSpeaking}
                          className="inline-flex h-11 items-center gap-1 rounded-full bg-rose-500/15 px-3.5 text-xs font-semibold text-rose-700 hover:bg-rose-500/25 dark:text-rose-200"
                        >
                          <VolumeX className="h-4 w-4" /> Stop
                        </button>
                        <button
                          type="button"
                          onClick={voice.startListening}
                          title="Interrupt and speak"
                          aria-label="Reply by voice"
                          className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-gradient-to-br from-violet-600 to-cyan-500 text-white shadow-sm transition hover:brightness-110 active:scale-95"
                        >
                          <Mic className="h-5 w-5" />
                        </button>
                      </div>
                    </div>
                  ) : (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        sendMessage(textInput);
                      }}
                      className="flex items-center gap-2 rounded-3xl border border-slate-200 bg-slate-50 p-1.5 shadow-xs focus-within:border-violet-500 dark:border-white/10 dark:bg-[#0C0A18]"
                    >
                      <input
                        type="text"
                        value={textInput}
                        onChange={(e) => setTextInput(e.target.value)}
                        placeholder={
                          voice.phase === "requesting_permission"
                            ? "Allow microphone access..."
                            : "Ask or tap mic (Hindi, Gujarati, English)..."
                        }
                        className="min-h-[44px] min-w-0 flex-1 bg-transparent px-3.5 py-2 text-base text-slate-900 placeholder:text-slate-400 focus:outline-none sm:text-sm dark:text-white"
                      />
                      {textInput.trim() && (
                        <button
                          type="submit"
                          disabled={voice.phase === "processing"}
                          className="inline-flex h-11 shrink-0 items-center gap-1.5 rounded-full bg-gradient-to-r from-violet-600 to-cyan-600 px-4 text-xs font-semibold text-white shadow-sm hover:brightness-110 disabled:opacity-50"
                        >
                          {reviewBeforeSend ? (
                            <>
                              <Check className="h-4 w-4" /> Confirm
                            </>
                          ) : (
                            <>
                              <Send className="h-4 w-4" /> Send
                            </>
                          )}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={voice.startListening}
                        disabled={voice.phase === "processing"}
                        title="Speak directly in Hindi, Gujarati, or English"
                        aria-label="Start voice message"
                        className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-violet-600 via-fuchsia-500 to-cyan-500 text-white shadow-md transition hover:scale-105 hover:brightness-110 active:scale-95 disabled:opacity-50"
                      >
                        <Mic className="h-5 w-5" />
                      </button>
                    </form>
                  )}
                </div>
              </section>
            </>
          )}

          {activeModule === "farmer" && (
            <FarmerModule
              defaultLocation={user?.location || "Ahmedabad"}
              onAskVoiceAssistant={(prompt) => sendMessage(prompt)}
            />
          )}

          {activeModule === "business" && (
            <BusinessModule
              transactions={transactions}
              onRefresh={refreshData}
              onAskVoiceAssistant={(prompt) => sendMessage(prompt)}
            />
          )}

          {activeModule === "yojana" && (
            <YojanaModule onAskVoiceAssistant={(prompt) => sendMessage(prompt)} />
          )}

          {activeModule === "daily" && (
            <DailyModule
              reminders={reminders}
              onRefresh={refreshData}
              onAskVoiceAssistant={(prompt) => sendMessage(prompt)}
            />
          )}
        </main>
      </div>

      <footer className="mt-4 border-t border-slate-200 px-4 py-5 pb-24 text-center text-xs text-slate-500 lg:mt-10 lg:pb-5 dark:border-white/10 dark:text-slate-400 no-print">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-3 sm:flex-row">
          <div>
            <strong>AWAAZ SAATHI</strong> – Technology should understand people, not force people to understand technology.
          </div>
          <div className="inline-flex items-center gap-2.5 rounded-full border border-slate-200 bg-white px-3 py-1.5 shadow-xs dark:border-violet-400/20 dark:bg-[#12101E]">
            <img
              src="/mohit-sadhu.jpg"
              alt="Mohit Sadhu"
              className="h-7 w-7 rounded-full object-cover object-top ring-1 ring-cyan-400/80"
            />
            <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
              Developed by <strong className="text-slate-900 dark:text-white">Mohit Sadhu</strong>
            </span>
          </div>
        </div>
      </footer>

      {/* Mobile Bottom App Navigation Bar */}
      <nav
        aria-label="Mobile bottom navigation"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200/80 glass-panel px-1.5 pt-1.5 pb-[calc(0.4rem+env(safe-area-inset-bottom))] lg:hidden dark:border-white/10 no-print"
      >
        <div className="mx-auto grid max-w-lg grid-cols-5 gap-1">
          {NAV_ITEMS.slice(0, 5).map((item) => {
            const Icon = item.icon;
            const active = activeModule === item.id;
            const shortLabel =
              item.id === "assistant"
                ? "Voice"
                : item.label.replace(" Saathi", "");
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveModule(item.id);
                  setMobileMenuOpen(false);
                  window.scrollTo({ top: 0, behavior: "smooth" });
                }}
                className={`flex min-h-[48px] flex-col items-center justify-center gap-0.5 rounded-2xl px-1 py-1 text-[10px] font-semibold transition ${
                  active
                    ? "bg-violet-500/15 text-violet-700 dark:bg-violet-500/25 dark:text-cyan-300"
                    : "text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
                }`}
              >
                <Icon className={`h-5 w-5 ${active ? "text-violet-600 dark:text-cyan-400" : ""}`} />
                <span className="truncate">{shortLabel}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
