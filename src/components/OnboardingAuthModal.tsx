"use client";

import { useEffect, useState } from "react";
import {
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  Globe,
  HeartHandshake,
  MapPin,
  ShieldAlert,
  ShieldCheck,
  Sprout,
  Store,
  UserCheck,
  Users,
  X,
} from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";
import { MIN_PASSWORD_LENGTH } from "@/lib/auth/password-policy";
import { CATEGORY_PROFILES, SUPPORTED_LANGUAGES } from "@/lib/constants/languages";
import { LanguageCode, UserCategory, UserProfile } from "@/types";

const CATEGORY_ICONS: Record<UserCategory, typeof Sprout> = {
  farmer: Sprout,
  shopkeeper: Store,
  senior: HeartHandshake,
  citizen: Users,
};

export function OnboardingAuthModal({
  initialMode = "login",
  onClose,
  onAuthenticated,
}: {
  initialMode?: "onboarding" | "login" | "register";
  onClose?: () => void;
  onAuthenticated: (user: UserProfile) => void;
}) {
  const [mode, setMode] = useState<"onboarding" | "login" | "register">(initialMode);
  const [category, setCategory] = useState<UserCategory>("farmer");
  const [preferredLanguage, setPreferredLanguage] = useState<LanguageCode>("auto");
  const [location, setLocation] = useState("Ahmedabad");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [phone, setPhone] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [createdUsername, setCreatedUsername] = useState<string | null>(null);
  const [lockoutSeconds, setLockoutSeconds] = useState(0);

  useEffect(() => {
    setMode(initialMode);
    setError(null);
  }, [initialMode]);

  useEffect(() => {
    if (lockoutSeconds <= 0) return;
    const timer = setInterval(() => {
      setLockoutSeconds((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [lockoutSeconds]);

  const parseResponseJson = async (
    res: Response
  ): Promise<{
    user?: UserProfile;
    requiresLogin?: boolean;
    username?: string;
    email?: string;
    emailDelivery?: { sent?: boolean; provider?: string; reason?: string };
    error?: string;
    retryAfterSeconds?: number;
  }> => {
    const raw = await res.text();
    if (!raw) return {};
    try {
      return JSON.parse(raw) as {
        user?: UserProfile;
        requiresLogin?: boolean;
        username?: string;
        email?: string;
        emailDelivery?: { sent?: boolean; provider?: string; reason?: string };
        error?: string;
        retryAfterSeconds?: number;
      };
    } catch {
      return {
        error: `Server returned unexpected response (${res.status}).`,
      };
    }
  };

  const handleGuestStart = async () => {
    setLoading(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/auth/guest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim() || `${CATEGORY_PROFILES[category].label} Saathi`,
          category,
          preferredLanguage,
          location: location.trim() || "Ahmedabad",
        }),
      });
      const data = await parseResponseJson(res);
      if (!res.ok || !data.user) {
        setError(data.error || "Could not start guest session.");
      } else {
        onAuthenticated(data.user);
      }
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (mode === "login" && lockoutSeconds > 0) {
      setError(`Sign-in temporarily locked. Please wait ${lockoutSeconds}s.`);
      return;
    }

    if (mode === "register" && password !== confirmPassword) {
      setError("Passwords do not match. Please re-enter the same password.");
      return;
    }

    setLoading(true);
    setError(null);
    setNotice(null);
    try {
      const endpoint = mode === "login" ? "/api/auth/login" : "/api/auth/register";
      const payload =
        mode === "login"
          ? { identifier, password }
          : {
              name,
              email,
              phone,
              password,
              category,
              preferredLanguage,
              location,
            };

      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await parseResponseJson(res);

      if (!res.ok) {
        if (res.status === 429 && typeof data.retryAfterSeconds === "number") {
          setLockoutSeconds(data.retryAfterSeconds);
        }
        setError(data.error || "Authentication failed.");
        return;
      }

      if (mode === "register" && data.requiresLogin) {
        // Feature #1 & #2: Do not open dashboard automatically after registration.
        // Redirect user to Sign In tab with their generated username pre-filled.
        const uname = data.username || email;
        setCreatedUsername(uname);
        setIdentifier(uname);
        setPassword("");
        setConfirmPassword("");
        setMode("login");
        if (data.emailDelivery?.sent) {
          setNotice(
            `Account created! Your Username (${uname}) and Password have been sent to ${data.email}. Please login below to open your dashboard.`
          );
        } else {
          setNotice(
            `Account created! Your Username is "${uname}". Email delivery is not configured on this server yet (${
              data.emailDelivery?.reason || "set SMTP_USER + SMTP_PASS or RESEND_API_KEY"
            }) — please login below using your Username & Password.`
          );
        }
        return;
      }

      if (!data.user) {
        setError(data.error || "Authentication failed.");
      } else {
        setLockoutSeconds(0);
        onAuthenticated(data.user);
      }
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-[#08070F]/85 p-3 py-5 backdrop-blur-md sm:items-center sm:p-4">
      <div className="my-auto w-full max-w-2xl rounded-3xl border border-violet-200/80 bg-white p-4 shadow-2xl ring-1 ring-violet-500/15 dark:border-violet-400/20 dark:bg-[#12101E] sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-5 dark:border-white/10">
          <BrandLogo />
          <div className="flex items-center gap-2">
            <div className="flex rounded-xl bg-slate-100 p-1 text-xs font-semibold dark:bg-[#0C0A18]">
              <button
                type="button"
                onClick={() => {
                  setMode("onboarding");
                  setError(null);
                  setNotice(null);
                }}
                className={`rounded-lg px-3 py-1.5 transition ${
                  mode === "onboarding"
                    ? "bg-white text-slate-900 shadow-sm dark:bg-[#231845] dark:text-white"
                    : "text-slate-600 dark:text-slate-400"
                }`}
              >
                Quick Setup
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode("login");
                  setError(null);
                }}
                className={`rounded-lg px-3 py-1.5 transition ${
                  mode === "login"
                    ? "bg-white text-slate-900 shadow-sm dark:bg-[#231845] dark:text-white"
                    : "text-slate-600 dark:text-slate-400"
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode("register");
                  setError(null);
                  setNotice(null);
                }}
                className={`rounded-lg px-3 py-1.5 transition ${
                  mode === "register"
                    ? "bg-white text-slate-900 shadow-sm dark:bg-[#231845] dark:text-white"
                    : "text-slate-600 dark:text-slate-400"
                }`}
              >
                Create Account
              </button>
            </div>
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl p-2 text-slate-500 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-white/10"
                aria-label="Close sign in dialog"
              >
                <X className="h-5 w-5" />
              </button>
            )}
          </div>
        </div>

        <div className="mt-5">
          <h1 className="text-xl font-bold text-slate-900 dark:text-white sm:text-2xl">
            {mode === "login"
              ? "Sign in to your Awaaz Saathi account"
              : mode === "register"
              ? "Create your Awaaz Saathi account"
              : "Namaste! Customize your Awaaz Saathi experience"}
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
            {mode === "login"
              ? "Enter your Username (or registered email) and Password to continue. You stay signed in automatically across visits."
              : mode === "register"
              ? "Your unique Username & Password will be sent to your email so you can log in."
              : "Speak naturally in Gujarati, Hindi, English, Marathi, or mix languages freely."}
          </p>
        </div>

        {mode !== "login" && (
          <div className="mt-5">
            <label className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              1. Who are you using Awaaz Saathi as?
            </label>
            <div className="mt-2.5 grid grid-cols-1 gap-3 sm:grid-cols-2">
              {(Object.keys(CATEGORY_PROFILES) as UserCategory[]).map((catKey) => {
                const profile = CATEGORY_PROFILES[catKey];
                const Icon = CATEGORY_ICONS[catKey];
                const selected = category === catKey;
                return (
                  <button
                    key={catKey}
                    type="button"
                    onClick={() => setCategory(catKey)}
                    className={`flex items-start gap-3 rounded-2xl border p-3.5 text-left transition ${
                      selected
                        ? "border-violet-500 bg-violet-50/75 ring-2 ring-violet-500/25 dark:border-cyan-400/70 dark:bg-violet-500/15"
                        : "border-slate-200 hover:border-violet-300 dark:border-white/10 dark:hover:border-violet-400/30"
                    }`}
                  >
                    <div
                      className={`mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                        selected
                          ? "bg-gradient-to-br from-violet-600 to-cyan-500 text-white"
                          : "bg-slate-100 text-slate-700 dark:bg-[#1D1736] dark:text-slate-200"
                      }`}
                    >
                      <Icon className="h-5 w-5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-slate-900 dark:text-white">
                          {profile.label}
                        </span>
                        {selected && <Check className="h-4 w-4 text-violet-600 dark:text-cyan-400" />}
                      </div>
                      <p className="text-[11px] font-medium text-cyan-700 dark:text-cyan-300">
                        {profile.hindiLabel}
                      </p>
                      <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                        {profile.description}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300">
                  <Globe className="h-3.5 w-3.5 text-violet-600 dark:text-cyan-400" />
                  Preferred Voice Language
                </label>
                <select
                  value={preferredLanguage}
                  onChange={(e) => setPreferredLanguage(e.target.value as LanguageCode)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-base text-slate-900 focus:border-violet-500 focus:outline-none sm:text-sm dark:border-white/10 dark:bg-[#0C0A18] dark:text-white"
                >
                  {SUPPORTED_LANGUAGES.map((lang) => (
                    <option key={lang.code} value={lang.code}>
                      {lang.name} ({lang.nativeName})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300">
                  <MapPin className="h-3.5 w-3.5 text-emerald-500" />
                  City / Village (for Weather & Mandi)
                </label>
                <input
                  type="text"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="e.g. Ahmedabad, Rajkot, Pune"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-base text-slate-900 focus:border-violet-500 focus:outline-none sm:text-sm dark:border-white/10 dark:bg-[#0C0A18] dark:text-white"
                />
              </div>
            </div>
          </div>
        )}

        {notice && (
          <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-xs text-slate-800 dark:border-white/15 dark:bg-[#0C0A18] dark:text-slate-200">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-cyan-500" />
            <div className="space-y-1">
              <p>{notice}</p>
              {createdUsername && (
                <p className="font-mono text-xs font-bold text-violet-700 dark:text-cyan-300">
                  Username: {createdUsername}
                </p>
              )}
            </div>
          </div>
        )}

        {error && (
          <div className="mt-4 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">
            {error}
          </div>
        )}

        {mode === "onboarding" ? (
          <div className="mt-6 space-y-3">
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Your name (optional for Guest Mode)"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-violet-500 focus:outline-none dark:border-white/10 dark:bg-[#0C0A18] dark:text-white"
            />
            <div className="flex flex-col gap-2.5 sm:flex-row">
              <button
                type="button"
                disabled={loading}
                onClick={handleGuestStart}
                className="flex flex-1 items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-violet-600 via-fuchsia-600 to-cyan-600 px-5 py-3.5 text-sm font-semibold text-white shadow-lg shadow-violet-950/25 transition hover:brightness-110 disabled:opacity-60"
              >
                <UserCheck className="h-4 w-4 text-cyan-200" />
                {loading ? "Starting..." : "Continue Without Login"}
              </button>
              <button
                type="button"
                onClick={() => setMode("register")}
                className="rounded-2xl border border-slate-200 px-5 py-3.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-white/15 dark:text-slate-200 dark:hover:bg-white/5"
              >
                Create Account
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleAuthSubmit} className="mt-5 space-y-3">
            {mode === "register" && (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Full Name *"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm dark:border-white/10 dark:bg-[#0C0A18] dark:text-white"
                />
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="Mobile Number (optional)"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm dark:border-white/10 dark:bg-[#0C0A18] dark:text-white"
                />
              </div>
            )}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {mode === "login" ? (
                <input
                  type="text"
                  required
                  autoComplete="username"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="Username or Email *"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm dark:border-white/10 dark:bg-[#0C0A18] dark:text-white"
                />
              ) : (
                <input
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Email address *"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm dark:border-white/10 dark:bg-[#0C0A18] dark:text-white"
                />
              )}
              <div className="relative">
                <input
                  type={showPassword ? "text" : "password"}
                  required
                  minLength={mode === "register" ? MIN_PASSWORD_LENGTH : 6}
                  maxLength={128}
                  autoComplete={mode === "login" ? "current-password" : "new-password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={
                    mode === "register"
                      ? `Password (min ${MIN_PASSWORD_LENGTH} chars) *`
                      : "Password *"
                  }
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-3.5 pr-10 text-sm dark:border-white/10 dark:bg-[#0C0A18] dark:text-white"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-2.5 top-2.5 rounded-lg p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {mode === "register" && (
              <div className="space-y-1.5">
                <div className="relative">
                  <input
                    type={showConfirmPassword ? "text" : "password"}
                    required
                    minLength={MIN_PASSWORD_LENGTH}
                    maxLength={128}
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Confirm Password *"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-3.5 pr-10 text-sm dark:border-white/10 dark:bg-[#0C0A18] dark:text-white"
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPassword((v) => !v)}
                    className="absolute right-2.5 top-2.5 rounded-lg p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                    aria-label={showConfirmPassword ? "Hide confirm password" : "Show confirm password"}
                  >
                    {showConfirmPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Use at least 8 characters with uppercase, lowercase, and a number or symbol.
                </p>
              </div>
            )}

            {mode === "login" && lockoutSeconds > 0 && (
              <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-medium text-slate-700 dark:border-white/10 dark:bg-[#0C0A18] dark:text-slate-200">
                <ShieldAlert className="h-4 w-4 shrink-0" />
                <span>
                  Too many attempts. Retry in{" "}
                  <strong>
                    {Math.floor(lockoutSeconds / 60)}:
                    {String(lockoutSeconds % 60).padStart(2, "0")}
                  </strong>
                  .
                </span>
              </div>
            )}

            <div className="flex flex-col gap-2.5 pt-2 sm:flex-row">
              <button
                type="submit"
                disabled={loading || (mode === "login" && lockoutSeconds > 0)}
                className="flex-1 rounded-2xl bg-gradient-to-r from-violet-600 to-cyan-500 px-5 py-3 text-sm font-semibold text-white shadow-md transition hover:brightness-105 disabled:opacity-60"
              >
                {loading
                  ? "Please wait..."
                  : mode === "login"
                  ? lockoutSeconds > 0
                    ? `Locked (${lockoutSeconds}s)`
                    : "Sign In"
                  : "Create Account"}
              </button>
              <button
                type="button"
                onClick={handleGuestStart}
                className="rounded-2xl border border-slate-200 px-4 py-3 text-xs font-semibold text-slate-600 hover:bg-slate-50 dark:border-white/10 dark:text-slate-300 dark:hover:bg-white/5"
              >
                Continue Without Login
              </button>
            </div>
          </form>
        )}

        <div className="mt-5 flex items-center gap-2 rounded-xl bg-emerald-50/80 px-3.5 py-2.5 text-xs text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-300">
          <ShieldCheck className="h-4 w-4 shrink-0" />
          <span>
            Privacy-first: Microphone is only activated when you tap Speak. Financial records and reminders are never saved without your confirmation.
          </span>
        </div>
      </div>
    </div>
  );
}
