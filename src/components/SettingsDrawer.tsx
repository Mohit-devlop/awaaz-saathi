"use client";

import { useEffect, useState } from "react";
import {
  CheckCircle2,
  Cpu,
  LogOut,
  Mic,
  Shield,
  Trash2,
  Volume2,
  X,
} from "lucide-react";
import { CATEGORY_PROFILES, SUPPORTED_LANGUAGES } from "@/lib/constants/languages";
import { MicPermissionState } from "@/lib/voice/useVoiceEngine";
import {
  LanguageCode,
  NoiseEnvironment,
  ProviderHealth,
  UserCategory,
  UserProfile,
} from "@/types";

export function SettingsDrawer({
  open,
  onClose,
  user,
  health,
  micPermission,
  onUpdateProfile,
  onClearHistory,
  onLogout,
}: {
  open: boolean;
  onClose: () => void;
  user: UserProfile;
  health: ProviderHealth | null;
  micPermission: MicPermissionState;
  onUpdateProfile: (updates: Partial<UserProfile>) => Promise<void>;
  onClearHistory: () => Promise<void>;
  onLogout: () => Promise<void>;
}) {
  const [name, setName] = useState(user.name);
  const [location, setLocation] = useState(user.location);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setName(user.name);
    setLocation(user.location);
  }, [user.name, user.location]);

  if (!open) return null;

  const handleSaveBasic = async () => {
    setSaving(true);
    await onUpdateProfile({ name, location });
    setSaving(false);
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/50 backdrop-blur-xs">
      <div className="flex h-full w-full max-w-md flex-col overflow-y-auto bg-white p-5 pb-[calc(1.5rem+env(safe-area-inset-bottom))] shadow-2xl sm:p-6 dark:bg-[#12101E]">
        <div className="flex items-center justify-between border-b border-slate-200 pb-4 dark:border-white/10">
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              Profile & Voice Settings
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {user.isGuest ? "Guest Session" : user.email}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-2 text-slate-500 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-white/10"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-5 space-y-5">
          {/* Profile basics */}
          <div className="space-y-3">
            <label className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Account & Category
            </label>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Your Name"
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm dark:border-white/10 dark:bg-[#0C0A18] dark:text-white"
              />
              <input
                type="text"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="City / Village"
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm dark:border-white/10 dark:bg-[#0C0A18] dark:text-white"
              />
            </div>
            <button
              type="button"
              disabled={saving}
              onClick={handleSaveBasic}
              className="rounded-xl bg-gradient-to-r from-violet-600 to-cyan-600 px-3.5 py-2 text-xs font-semibold text-white shadow-xs hover:brightness-110"
            >
              {saving ? "Saving..." : "Save Name & Location"}
            </button>

            <div className="grid grid-cols-2 gap-2 pt-1">
              {(Object.keys(CATEGORY_PROFILES) as UserCategory[]).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => onUpdateProfile({ category: cat })}
                  className={`rounded-xl border px-3 py-2 text-left text-xs font-semibold transition ${
                    user.category === cat
                      ? "border-violet-500 bg-violet-50 text-violet-700 dark:border-cyan-400/60 dark:bg-violet-500/15 dark:text-cyan-300"
                      : "border-slate-200 text-slate-700 dark:border-white/10 dark:text-slate-300"
                  }`}
                >
                  {CATEGORY_PROFILES[cat].label}
                </button>
              ))}
            </div>
          </div>

          {/* Language & Voice */}
          <div className="space-y-3 border-t border-slate-200 pt-4 dark:border-white/10">
            <label className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Language & Noise Environment
            </label>
            <select
              value={user.preferredLanguage}
              onChange={(e) =>
                onUpdateProfile({ preferredLanguage: e.target.value as LanguageCode })
              }
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm dark:border-white/10 dark:bg-[#0C0A18] dark:text-white"
            >
              {SUPPORTED_LANGUAGES.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.name} ({l.nativeName})
                </option>
              ))}
            </select>

            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: "quiet", label: "Quiet Room" },
                  { id: "market", label: "Busy Market" },
                  { id: "village", label: "Outdoor / Farm" },
                ] as { id: NoiseEnvironment; label: string }[]
              ).map((env) => (
                <button
                  key={env.id}
                  type="button"
                  onClick={() => onUpdateProfile({ noiseEnvironment: env.id })}
                  className={`rounded-xl border px-2 py-2 text-xs font-semibold transition ${
                    user.noiseEnvironment === env.id
                      ? "border-emerald-500 bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300"
                      : "border-slate-200 text-slate-600 dark:border-white/10 dark:text-slate-300"
                  }`}
                >
                  {env.label}
                </button>
              ))}
            </div>

            <div className="space-y-2 pt-1">
              <label className="flex items-center justify-between rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm dark:border-white/10">
                <span className="flex items-center gap-2 font-medium">
                  <Volume2 className="h-4 w-4 text-violet-500 dark:text-cyan-400" />
                  Auto-speak AI replies
                </span>
                <input
                  type="checkbox"
                  checked={user.autoSpeak}
                  onChange={(e) => onUpdateProfile({ autoSpeak: e.target.checked })}
                  className="h-4 w-4 accent-violet-600"
                />
              </label>

              <label className="flex items-center justify-between rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm dark:border-white/10">
                <span className="flex items-center gap-2 font-medium">
                  <Mic className="h-4 w-4 text-emerald-500" />
                  Continuous conversation mode
                </span>
                <input
                  type="checkbox"
                  checked={user.continuousListening}
                  onChange={(e) =>
                    onUpdateProfile({ continuousListening: e.target.checked })
                  }
                  className="h-4 w-4 accent-emerald-600"
                />
              </label>

              <label className="flex items-center justify-between rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm dark:border-white/10">
                <span className="font-medium">Large Accessible Text (Senior Friendly)</span>
                <input
                  type="checkbox"
                  checked={user.largeText}
                  onChange={(e) => onUpdateProfile({ largeText: e.target.checked })}
                  className="h-4 w-4 accent-violet-600"
                />
              </label>
            </div>
          </div>

          {/* Privacy & Live Provider Health */}
          <div className="space-y-2.5 border-t border-slate-200 pt-4 dark:border-white/10">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              <Cpu className="h-3.5 w-3.5" />
              System Providers & Privacy
            </div>
            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3.5 text-xs space-y-2 dark:border-white/10 dark:bg-[#0C0A18]">
              <div className="flex items-center justify-between">
                <span>Microphone Permission</span>
                <span
                  className={`font-semibold ${
                    micPermission === "granted"
                      ? "text-emerald-600 dark:text-emerald-400"
                      : micPermission === "denied"
                      ? "text-red-600"
                      : "text-amber-600"
                  }`}
                >
                  {micPermission}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span>Database</span>
                <span
                  className={`font-semibold ${
                    health?.database.ready
                      ? "text-emerald-600 dark:text-emerald-400"
                      : "text-amber-600 dark:text-amber-400"
                  }`}
                >
                  {health?.database.provider ?? "sqlite"} (
                  {health?.database.ready
                    ? "connected"
                    : "needs DATABASE_URL or Supabase setup on Vercel"})
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span>Live Weather (Open-Meteo)</span>
                <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                  Active (No Key Needed)
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span>Conversational LLM</span>
                {health?.llm.configured ? (
                  <span className="inline-flex items-center gap-1 font-semibold text-emerald-600 dark:text-emerald-400">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    {health.llm.provider} ({health.llm.model})
                  </span>
                ) : (
                  <span className="font-semibold text-amber-600 dark:text-amber-400">
                    Not configured (.env.local)
                  </span>
                )}
              </div>
              <div className="flex items-center justify-between">
                <span>Live Mandi (data.gov.in)</span>
                <span
                  className={`font-semibold ${
                    health?.mandi.configured
                      ? "text-emerald-600 dark:text-emerald-400"
                      : "text-amber-600 dark:text-amber-400"
                  }`}
                >
                  {health?.mandi.configured ? "Configured" : "Not configured"}
                </span>
              </div>
            </div>

            <div className="flex items-start gap-2 rounded-xl bg-slate-100 p-3 text-[11px] text-slate-600 dark:bg-white/5 dark:text-slate-300">
              <Shield className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
              <span>
                API keys stay strictly on the server. Audio is never recorded in the background without clicking the microphone.
              </span>
            </div>
          </div>

          {/* Danger / Session actions */}
          <div className="flex flex-col gap-2 border-t border-slate-200 pt-4 dark:border-white/10">
            <button
              type="button"
              onClick={onClearHistory}
              className="flex items-center justify-center gap-2 rounded-xl border border-red-200 px-4 py-2.5 text-xs font-semibold text-red-600 hover:bg-red-50 dark:border-red-500/30 dark:text-red-400 dark:hover:bg-red-500/10"
            >
              <Trash2 className="h-4 w-4" />
              Clear All Conversation History
            </button>
            <button
              type="button"
              onClick={onLogout}
              className="flex items-center justify-center gap-2 rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-white/10 dark:text-slate-200 dark:hover:bg-white/5"
            >
              <LogOut className="h-4 w-4" />
              Sign Out / Switch User Category
            </button>
          </div>

          {/* Developer Credit */}
          <div className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-3 dark:border-violet-500/20 dark:bg-[#0C0A18]">
            <img
              src="/mohit-sadhu.jpg"
              alt="Mohit Sadhu"
              className="h-11 w-11 shrink-0 rounded-full object-cover object-top ring-2 ring-cyan-400/80"
            />
            <div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-violet-600 dark:text-cyan-400">
                Developed by
              </div>
              <div className="text-sm font-bold text-slate-900 dark:text-white">
                Mohit Sadhu
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
