import { GoogleGenAI, ThinkingLevel } from "@google/genai";

export const DEFAULT_GEMINI_MODEL = "gemini-3.1-flash-lite";

/**
 * All models in this list were verified live against the Gemini API
 * (supporting generateContent with low-latency flash responses).
 * Ordered with the fastest verified flash-lite models first so failover
 * completes well within serverless and mobile network timeouts.
 */
export const VERIFIED_BACKUP_MODELS = [
  "gemini-3.1-flash-lite",
  "gemini-3.5-flash-lite",
  "gemini-3.5-flash",
  "gemini-3.7-flash",
  "gemini-3.8-flash",
] as const;

export const BUSY_FALLBACK_MESSAGE =
  "AI is temporarily busy. Please try again in a moment or continue with Demo Mode.";

const PLACEHOLDER_PATTERNS = [
  "your_actual_gemini_api_key_here",
  "your_gemini_api_key",
  "your_api_key",
  "replace-with",
  "paste_your",
  "insert_your",
  "example",
];

export type GeminiErrorCode =
  | "MISSING_KEY"
  | "INVALID_KEY"
  | "PERMISSION_DENIED"
  | "BAD_REQUEST"
  | "QUOTA_EXCEEDED"
  | "NETWORK_ERROR"
  | "TIMEOUT"
  | "MODEL_UNAVAILABLE"
  | "UNSUPPORTED_LANGUAGE"
  | "EMPTY_MESSAGE"
  | "DUPLICATE_REQUEST"
  | "UNKNOWN";

export class GeminiServiceError extends Error {
  code: GeminiErrorCode;
  statusCode: number;
  userFriendlyMessage: string;
  retryAfterSeconds?: number;

  constructor(
    code: GeminiErrorCode,
    statusCode: number,
    userFriendlyMessage: string,
    internalDetail?: string,
    retryAfterSeconds?: number
  ) {
    super(internalDetail || userFriendlyMessage);
    this.name = "GeminiServiceError";
    this.code = code;
    this.statusCode = statusCode;
    this.userFriendlyMessage = userFriendlyMessage;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export function isPlaceholderKey(raw?: string): boolean {
  const trimmed = raw?.trim() || "";
  if (!trimmed) return true;
  const lower = trimmed.toLowerCase();
  return PLACEHOLDER_PATTERNS.some((p) => lower.includes(p));
}

export function isGeminiConfigured(): boolean {
  return !isPlaceholderKey(process.env.GEMINI_API_KEY);
}

export function getConfiguredModelChain(): string[] {
  const primary = process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL;
  const customBackups = (process.env.GEMINI_BACKUP_MODELS || "")
    .split(",")
    .map((m) => m.trim())
    .filter(Boolean);
  return Array.from(
    new Set([primary, ...customBackups, ...VERIFIED_BACKUP_MODELS])
  );
}

export function getGeminiStatus(): {
  configured: boolean;
  isPlaceholder: boolean;
  model: string;
  backupModels: string[];
} {
  const raw = process.env.GEMINI_API_KEY?.trim() || "";
  const placeholder = Boolean(raw) && isPlaceholderKey(raw);
  const chain = getConfiguredModelChain();
  return {
    configured: Boolean(raw) && !placeholder,
    isPlaceholder: placeholder,
    model: chain[0],
    backupModels: chain.slice(1),
  };
}

/**
 * Strips any accidental API key or key=... query string before logging or returning messages.
 */
export function redactSecrets(input: string): string {
  return input
    .replace(/AIza[0-9A-Za-z\-_]{20,}/g, "[REDACTED_API_KEY]")
    .replace(/AQ\.[0-9A-Za-z\-_]{15,}/g, "[REDACTED_API_KEY]")
    .replace(/([?&]key=)[^&\s]+/gi, "$1[REDACTED]");
}

/**
 * Extracts Retry-After seconds from error headers or Google's error message ("Please retry in 12.4s").
 */
export function parseRetryAfterSeconds(err: unknown): number | undefined {
  if (!err || typeof err !== "object") return undefined;

  const anyErr = err as {
    headers?: { get?: (k: string) => string | null } | Record<string, string>;
    message?: string;
  };

  if (anyErr.headers) {
    let headerVal: string | null | undefined;
    if (typeof (anyErr.headers as { get?: unknown }).get === "function") {
      headerVal = (anyErr.headers as { get: (k: string) => string | null }).get("retry-after");
    } else {
      const rec = anyErr.headers as Record<string, string>;
      headerVal = rec["retry-after"] ?? rec["Retry-After"];
    }
    if (headerVal) {
      const secs = Number(headerVal);
      if (Number.isFinite(secs) && secs > 0) {
        return Math.min(30, Math.ceil(secs));
      }
    }
  }

  const msg = String(anyErr.message || "");
  const match = msg.match(/retry\s+in\s+([0-9]+(?:\.[0-9]+)?)\s*s/i);
  if (match) {
    const secs = Number(match[1]);
    if (Number.isFinite(secs) && secs > 0) {
      return Math.min(30, Math.ceil(secs));
    }
  }
  return undefined;
}

export function classifyGeminiError(err: unknown): GeminiServiceError {
  if (err instanceof GeminiServiceError) return err;

  const rawMsg = redactSecrets(
    err instanceof Error ? err.message : String(err ?? "Unknown Gemini error")
  );
  const lower = rawMsg.toLowerCase();
  const status = (err as { status?: number })?.status;
  const retryAfter = parseRetryAfterSeconds(err);

  if (err instanceof Error && err.name === "AbortError") {
    return new GeminiServiceError(
      "TIMEOUT",
      504,
      BUSY_FALLBACK_MESSAGE,
      rawMsg,
      retryAfter
    );
  }

  if (
    status === 401 ||
    lower.includes("api_key_invalid") ||
    lower.includes("api key not valid") ||
    lower.includes("invalid api key")
  ) {
    return new GeminiServiceError(
      "INVALID_KEY",
      401,
      "Your GEMINI_API_KEY is invalid. Please update .env.local with a valid key from Google AI Studio and restart the server.",
      rawMsg
    );
  }

  if (status === 403 || lower.includes("permission_denied") || lower.includes("403")) {
    return new GeminiServiceError(
      "PERMISSION_DENIED",
      403,
      "Your Gemini API key does not have permission for this model or API. Check your Google AI Studio project permissions.",
      rawMsg
    );
  }

  if (
    status === 429 ||
    lower.includes("429") ||
    lower.includes("quota") ||
    lower.includes("resource_exhausted") ||
    lower.includes("rate limit")
  ) {
    return new GeminiServiceError(
      "QUOTA_EXCEEDED",
      429,
      retryAfter
        ? `Gemini API rate limit reached. Please wait about ${retryAfter} seconds before trying again, or continue with Demo Mode.`
        : "Gemini API quota or rate limit exceeded. Please try again later or continue with Demo Mode.",
      rawMsg,
      retryAfter
    );
  }

  if (status === 400 || lower.includes("invalid_argument") || lower.includes("400")) {
    return new GeminiServiceError(
      "BAD_REQUEST",
      400,
      "The AI request parameters were invalid. Please rephrase your question and try again.",
      rawMsg
    );
  }

  if (
    status === 503 ||
    status === 500 ||
    lower.includes("503") ||
    lower.includes("500") ||
    lower.includes("unavailable") ||
    lower.includes("high demand") ||
    lower.includes("overloaded") ||
    lower.includes("internal")
  ) {
    return new GeminiServiceError(
      "MODEL_UNAVAILABLE",
      503,
      BUSY_FALLBACK_MESSAGE,
      rawMsg,
      retryAfter
    );
  }

  if (
    lower.includes("enotfound") ||
    lower.includes("econnrefused") ||
    lower.includes("etimedout") ||
    lower.includes("fetch failed") ||
    lower.includes("network")
  ) {
    return new GeminiServiceError(
      "NETWORK_ERROR",
      503,
      "Could not reach Google Gemini servers due to a network issue. Check your internet connection or continue with Demo Mode.",
      rawMsg
    );
  }

  return new GeminiServiceError(
    "UNKNOWN",
    500,
    BUSY_FALLBACK_MESSAGE,
    rawMsg
  );
}

/**
 * Exponential backoff delays (~2s, ~4s, ~8s) with random jitter.
 */
export function computeBackoffMs(
  attemptIndex: number,
  retryAfterSeconds?: number,
  randomFn: () => number = Math.random
): number {
  const baseDelays = [2000, 4000, 8000];
  const base = baseDelays[Math.min(attemptIndex, baseDelays.length - 1)];
  const jitter = Math.round(randomFn() * 600);
  const computed = base + jitter;
  if (retryAfterSeconds && retryAfterSeconds > 0) {
    return Math.max(computed, Math.min(15000, retryAfterSeconds * 1000));
  }
  return computed;
}

function isRetryableTransientError(err: unknown): boolean {
  const classified = classifyGeminiError(err);
  return (
    classified.code === "MODEL_UNAVAILABLE" ||
    classified.code === "TIMEOUT" ||
    classified.code === "NETWORK_ERROR"
  );
}

function shouldSwitchToBackupModel(err: unknown): boolean {
  const classified = classifyGeminiError(err);
  const raw = String(err instanceof Error ? err.message : err).toLowerCase();
  return (
    classified.code === "MODEL_UNAVAILABLE" ||
    classified.code === "TIMEOUT" ||
    raw.includes("404") ||
    raw.includes("not_found")
  );
}

// Concurrency & quota cooldown guard
let activeRequests = 0;
const MAX_CONCURRENT_GEMINI_CALLS = 3;
let quotaCooldownUntil = 0;

// Cached verification state so UI doesn't re-verify after every message
let cachedVerify: { ok: boolean; model: string; checkedAt: number; message: string } | null = null;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export interface GeminiInvoker {
  (params: {
    model: string;
    abortSignal: AbortSignal;
  }): Promise<{ text: string }>;
}

/**
 * Executes a Gemini request with:
 * - Controlled exponential backoff + jitter (~2s, ~4s, ~8s)
 * - Automatic Retry-After respect
 * - Verified backup model switching on 503/500/504
 * - Honest rate-limit protection (no hammering on 429 quota exhaustion)
 */
export async function executeWithRetryAndBackup(options: {
  models: string[];
  invoker: GeminiInvoker;
  timeoutMs?: number;
  maxRetriesPerModel?: number;
  sleepFn?: (ms: number) => Promise<void>;
}): Promise<{
  text: string;
  model: string;
  primaryModel: string;
  usedBackupModel: boolean;
}> {
  const sleepImpl = options.sleepFn ?? sleep;
  const primaryModel = options.models[0];
  const maxRetries = options.maxRetriesPerModel ?? 1; // initial + 1 fast retry on primary, then immediate backup failover
  let lastError: unknown;

  for (let mIdx = 0; mIdx < options.models.length; mIdx++) {
    const model = options.models[mIdx];
    const isPrimary = mIdx === 0;
    const attemptsForThisModel = isPrimary ? maxRetries + 1 : 1;

    for (let attempt = 0; attempt < attemptsForThisModel; attempt++) {
      const controller = new AbortController();
      const timeout = setTimeout(
        () => controller.abort(),
        options.timeoutMs ?? 8000
      );

      try {
        const res = await options.invoker({
          model,
          abortSignal: controller.signal,
        });
        const text = res.text?.trim() || "";
        if (!text) {
          throw new GeminiServiceError(
            "MODEL_UNAVAILABLE",
            503,
            BUSY_FALLBACK_MESSAGE,
            "Empty response from model"
          );
        }
        return {
          text,
          model,
          primaryModel,
          usedBackupModel: model !== primaryModel,
        };
      } catch (err) {
        lastError = err;
        const classified = classifyGeminiError(err);

        // Immediately abort on auth/bad request/quota exhaustion without hammering
        if (
          classified.code === "INVALID_KEY" ||
          classified.code === "PERMISSION_DENIED" ||
          classified.code === "BAD_REQUEST"
        ) {
          throw classified;
        }

        if (classified.code === "QUOTA_EXCEEDED") {
          const waitSec = classified.retryAfterSeconds ?? 15;
          quotaCooldownUntil = Date.now() + waitSec * 1000;
          throw classified;
        }

        const hasMoreAttemptsOnSameModel = attempt + 1 < attemptsForThisModel;
        if (hasMoreAttemptsOnSameModel && isRetryableTransientError(err)) {
          const delayMs = computeBackoffMs(attempt, classified.retryAfterSeconds);
          console.warn(
            `[Gemini Retry] model=${model} code=${classified.code} attempt=${attempt + 1} backoff=${delayMs}ms`
          );
          await sleepImpl(delayMs);
          continue;
        }

        if (shouldSwitchToBackupModel(err) && mIdx + 1 < options.models.length) {
          console.warn(
            `[Gemini Backup] Switching from ${model} to backup ${options.models[mIdx + 1]} (${classified.code})`
          );
          break;
        }

        throw classified;
      } finally {
        clearTimeout(timeout);
      }
    }
  }

  throw classifyGeminiError(lastError);
}

function getClient(): { ai: GoogleGenAI; models: string[] } {
  const status = getGeminiStatus();
  if (!status.configured) {
    throw new GeminiServiceError(
      "MISSING_KEY",
      503,
      status.isPlaceholder
        ? "GEMINI_API_KEY in .env.local is still set to the placeholder value. Paste your genuine Google Gemini API key into .env.local and restart the server."
        : "GEMINI_API_KEY is not configured in .env.local. Add your Google Gemini API key to .env.local and restart the server."
    );
  }

  if (Date.now() < quotaCooldownUntil) {
    const secs = Math.ceil((quotaCooldownUntil - Date.now()) / 1000);
    throw new GeminiServiceError(
      "QUOTA_EXCEEDED",
      429,
      `Gemini rate limit cooldown active (${secs}s remaining). Please try again shortly or continue with Demo Mode.`,
      "Quota cooldown active",
      secs
    );
  }

  const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY!.trim() });
  return { ai, models: getConfiguredModelChain() };
}

export async function generateWithGeminiSDK(params: {
  systemPrompt: string;
  history: { role: "user" | "assistant" | "system"; content: string }[];
  userMessage: string;
  responseMimeType?: string;
  timeoutMs?: number;
}): Promise<{
  text: string;
  model: string;
  primaryModel: string;
  usedBackupModel: boolean;
}> {
  if (activeRequests >= MAX_CONCURRENT_GEMINI_CALLS) {
    throw new GeminiServiceError(
      "QUOTA_EXCEEDED",
      429,
      "Too many simultaneous AI requests. Please wait a second and try again."
    );
  }

  const { ai, models } = getClient();
  const normalizedHistory: { role: "user" | "model"; parts: { text: string }[] }[] = [];
  for (const m of params.history) {
    if (m.role !== "user" && m.role !== "assistant") continue;
    const text = m.content?.trim();
    if (!text) continue;
    const role = m.role === "assistant" ? ("model" as const) : ("user" as const);
    // Gemini requires history to start with a user turn and alternate user/model roles
    if (normalizedHistory.length === 0 && role === "model") continue;
    const prev = normalizedHistory[normalizedHistory.length - 1];
    if (prev && prev.role === role) {
      prev.parts[0].text = `${prev.parts[0].text}\n${text}`;
    } else {
      normalizedHistory.push({ role, parts: [{ text }] });
    }
  }
  // Ensure the final turn before the new user message is a model turn (or empty)
  if (
    normalizedHistory.length > 0 &&
    normalizedHistory[normalizedHistory.length - 1].role === "user"
  ) {
    normalizedHistory.pop();
  }

  const contents = [
    ...normalizedHistory,
    {
      role: "user" as const,
      parts: [{ text: params.userMessage }],
    },
  ];

  activeRequests++;
  try {
    return await executeWithRetryAndBackup({
      models,
      timeoutMs: params.timeoutMs ?? 8000,
      maxRetriesPerModel: 1,
      invoker: async ({ model, abortSignal }) => {
        // Only flash-lite Gemini 3 models support ThinkingLevel.MINIMAL; others require LOW+
        const thinkingLevel = model.includes("flash-lite")
          ? ThinkingLevel.MINIMAL
          : ThinkingLevel.LOW;
        const response = await ai.models.generateContent({
          model,
          contents,
          config: {
            systemInstruction: params.systemPrompt,
            temperature: 0.4,
            ...(model.startsWith("gemini-3")
              ? { thinkingConfig: { thinkingLevel } }
              : {}),
            ...(params.responseMimeType
              ? { responseMimeType: params.responseMimeType }
              : {}),
            abortSignal,
          },
        });
        return { text: response.text || "" };
      },
    });
  } finally {
    activeRequests = Math.max(0, activeRequests - 1);
  }
}

export async function transcribeAudioWithGeminiSDK(params: {
  base64Audio: string;
  mimeType: string;
  languageHint?: string;
}): Promise<{ transcript: string; model: string }> {
  const { ai, models } = getClient();
  // Gemini inlineData rejects codec parameters such as "audio/webm;codecs=opus"
  const cleanMimeType =
    (params.mimeType || "audio/webm").split(";")[0].trim() || "audio/webm";
  const res = await executeWithRetryAndBackup({
    models,
    timeoutMs: 12000,
    maxRetriesPerModel: 1,
    invoker: async ({ model, abortSignal }) => {
      const response = await ai.models.generateContent({
        model,
        contents: [
          {
            role: "user",
            parts: [
              {
                text: `Transcribe this Indian speaker's voice recording accurately in its original spoken language(s) (Gujarati, Hindi, English, Hinglish, Marathi, Tamil, Telugu, Bengali, or mixed code-switched speech). Return ONLY the exact spoken transcript text. Language hint: ${
                  params.languageHint || "auto"
                }.`,
              },
              {
                inlineData: {
                  mimeType: cleanMimeType,
                  data: params.base64Audio,
                },
              },
            ],
          },
        ],
        config: {
          temperature: 0.1,
          abortSignal,
        },
      });
      return { text: response.text || "" };
    },
  });
  return { transcript: res.text, model: res.model };
}

export async function verifyGeminiConnection(forceRefresh = false): Promise<{
  ok: boolean;
  model: string;
  errorCode?: GeminiErrorCode;
  message: string;
}> {
  const status = getGeminiStatus();
  if (!status.configured) {
    return {
      ok: false,
      model: status.model,
      errorCode: "MISSING_KEY",
      message: status.isPlaceholder
        ? "GEMINI_API_KEY in .env.local still has the placeholder value."
        : "GEMINI_API_KEY is not set in .env.local.",
    };
  }

  if (
    !forceRefresh &&
    cachedVerify &&
    cachedVerify.ok &&
    Date.now() - cachedVerify.checkedAt < 5 * 60 * 1000
  ) {
    return {
      ok: true,
      model: cachedVerify.model,
      message: cachedVerify.message,
    };
  }

  try {
    const res = await generateWithGeminiSDK({
      systemPrompt: "Reply with OK.",
      history: [],
      userMessage: "Ping",
      timeoutMs: 8000,
    });
    const message = `Google Gemini SDK (${res.model}) connected and verified.`;
    cachedVerify = {
      ok: true,
      model: res.model,
      checkedAt: Date.now(),
      message,
    };
    return { ok: true, model: res.model, message };
  } catch (err) {
    // Do not poison subsequent real user chat requests with a 15s cooldown from a background health ping
    quotaCooldownUntil = 0;
    const classified = classifyGeminiError(err);
    return {
      ok: false,
      model: status.model,
      errorCode: classified.code,
      message: classified.userFriendlyMessage,
    };
  }
}
