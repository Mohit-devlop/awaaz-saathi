import test from "node:test";
import assert from "node:assert/strict";
import { detectLanguage, isSpeechUnclear } from "../ai/language-detector.ts";
import {
  BUSY_FALLBACK_MESSAGE,
  classifyGeminiError,
  computeBackoffMs,
  executeWithRetryAndBackup,
  isPlaceholderKey,
  parseRetryAfterSeconds,
  redactSecrets,
} from "../ai/gemini-client.ts";
import { hashPassword, verifyPassword } from "../auth/password.ts";
import { normalizePendingAction } from "../ai/pending-action.ts";

test("detectLanguage identifies Gujarati script", () => {
  const res = detectLanguage("મને આવતીકાલનું હવામાન જણાવો.");
  assert.equal(res.primaryCode, "gu");
  assert.equal(res.ttsBcp47, "gu-IN");
});

test("detectLanguage identifies Hinglish code-switching", () => {
  const res = detectLanguage("Kal Ahmedabad mein weather kaisa rahega?");
  assert.equal(res.primaryCode, "hi");
  assert.equal(res.isCodeSwitched, true);
  assert.ok(res.detectedLanguages.includes("English"));
});

test("detectLanguage identifies Romanized Gujarati + Hindi mix", () => {
  const res = detectLanguage("mara dukan ma 800 nu kharch lakhjo");
  assert.equal(res.primaryCode, "gu");
});

test("isSpeechUnclear flags empty or extreme noise but preserves all Indian scripts", () => {
  assert.equal(isSpeechUnclear("", 0.9), true);
  assert.equal(isSpeechUnclear("??!!", 0.9), true);
  assert.equal(isSpeechUnclear("hello", 0.1), true);
  assert.equal(isSpeechUnclear("મને આવતીકાલનું હવામાન જણાવો", 0.35), false);
  assert.equal(isSpeechUnclear("आज मौसम कैसा रहेगा", 0.4), false);
  assert.equal(isSpeechUnclear("நாளை வானிலை எப்படி இருக்கும்", 0.5), false);
  assert.equal(isSpeechUnclear("Aaj 2500 rupaye ki sale hui", 0.92), false);
});

test("password hashing and verification roundtrip", () => {
  const hash = hashPassword("Saathi@2026");
  assert.equal(verifyPassword("Saathi@2026", hash), true);
  assert.equal(verifyPassword("WrongPass", hash), false);
});

test("isPlaceholderKey detects empty and placeholder Gemini keys", () => {
  assert.equal(isPlaceholderKey(undefined), true);
  assert.equal(isPlaceholderKey(""), true);
  assert.equal(isPlaceholderKey("your_actual_gemini_api_key_here"), true);
  assert.equal(isPlaceholderKey("AIzaSyD-fake-example-test"), true);
  assert.equal(isPlaceholderKey("AQ.Ab8RN6LMOZrXkmlZvhU0rd8jRwAsnTUy44nB-RealFormat"), false);
});

test("redactSecrets strips AIza and AQ keys from error messages", () => {
  const leaked =
    "Failed ?key=secret123 AIzaSyD1234567890ABCDEFGHIJ and AQ.Ab8RN6LMOZrXkmlZvhU0rd8jRwAsnTUy44nB";
  const safe = redactSecrets(leaked);
  assert.equal(safe.includes("secret123"), false);
  assert.equal(safe.includes("AIzaSyD1234567890ABCDEFGHIJ"), false);
  assert.equal(safe.includes("AQ.Ab8RN6LMOZrXkmlZvhU0rd8jRwAsnTUy44nB"), false);
});

test("classifyGeminiError handles 503, 429, 403, 400, 401, 504, network", () => {
  assert.equal(classifyGeminiError(new Error("API_KEY_INVALID")).code, "INVALID_KEY");
  assert.equal(classifyGeminiError({ status: 403, message: "PERMISSION_DENIED" }).code, "PERMISSION_DENIED");
  assert.equal(classifyGeminiError({ status: 400, message: "INVALID_ARGUMENT" }).code, "BAD_REQUEST");
  assert.equal(classifyGeminiError({ status: 429, message: "429 RESOURCE_EXHAUSTED quota" }).code, "QUOTA_EXCEEDED");
  assert.equal(classifyGeminiError({ status: 503, message: "503 high demand UNAVAILABLE" }).code, "MODEL_UNAVAILABLE");
  assert.equal(classifyGeminiError(new Error("fetch failed ENOTFOUND")).code, "NETWORK_ERROR");
  const abortErr = new Error("Aborted");
  abortErr.name = "AbortError";
  assert.equal(classifyGeminiError(abortErr).code, "TIMEOUT");
});

test("computeBackoffMs follows 2s/4s/8s exponential schedule with jitter and Retry-After", () => {
  assert.equal(computeBackoffMs(0, undefined, () => 0.5), 2300);
  assert.equal(computeBackoffMs(1, undefined, () => 0.5), 4300);
  assert.equal(computeBackoffMs(2, undefined, () => 0.5), 8300);
  assert.equal(computeBackoffMs(0, 6, () => 0), 6000);
  assert.equal(parseRetryAfterSeconds({ message: "Please retry in 7.2s." }), 8);
});

test("executeWithRetryAndBackup retries 503 then switches to verified backup model", async () => {
  const calls: string[] = [];
  const backoffs: number[] = [];

  const result = await executeWithRetryAndBackup({
    models: ["gemini-3.1-flash-lite", "gemini-3.5-flash"],
    maxRetriesPerModel: 2,
    sleepFn: async (ms) => {
      backoffs.push(ms);
    },
    invoker: async ({ model }) => {
      calls.push(model);
      if (model === "gemini-3.1-flash-lite") {
        throw { status: 503, message: "503 high demand" };
      }
      return { text: "Backup succeeded" };
    },
  });

  assert.deepEqual(calls, [
    "gemini-3.1-flash-lite",
    "gemini-3.1-flash-lite",
    "gemini-3.1-flash-lite",
    "gemini-3.5-flash",
  ]);
  assert.equal(backoffs.length, 2);
  assert.equal(result.model, "gemini-3.5-flash");
  assert.equal(result.usedBackupModel, true);
  assert.equal(result.text, "Backup succeeded");
});

test("executeWithRetryAndBackup stops immediately on 429 quota exhaustion without hammering", async () => {
  let attempts = 0;
  await assert.rejects(
    () =>
      executeWithRetryAndBackup({
        models: ["gemini-3.1-flash-lite", "gemini-3.5-flash"],
        sleepFn: async () => {},
        invoker: async () => {
          attempts++;
          throw { status: 429, message: "Quota exceeded. Please retry in 10s" };
        },
      }),
    (err: unknown) => (err as { code?: string }).code === "QUOTA_EXCEEDED"
  );
  assert.equal(attempts, 1);
});

test("executeWithRetryAndBackup surfaces BUSY_FALLBACK_MESSAGE when all models return 503", async () => {
  await assert.rejects(
    () =>
      executeWithRetryAndBackup({
        models: ["gemini-3.1-flash-lite", "gemini-3.5-flash"],
        maxRetriesPerModel: 1,
        sleepFn: async () => {},
        invoker: async () => {
          throw { status: 503, message: "503 UNAVAILABLE" };
        },
      }),
    (err: unknown) =>
      (err as { userFriendlyMessage?: string }).userFriendlyMessage === BUSY_FALLBACK_MESSAGE
  );
});

test("normalizePendingAction handles string/missing amounts and invalid payloads safely", () => {
  assert.equal(normalizePendingAction(null), null);
  assert.equal(normalizePendingAction({ type: "unknown" }), null);

  const tx = normalizePendingAction({
    type: "transaction",
    transactionType: "bad-type",
    amount: "2500",
    item: null,
  });
  assert.deepEqual(tx, {
    type: "transaction",
    transactionType: "sale",
    amount: 2500,
    item: "",
    customerName: undefined,
    notes: undefined,
    needsClarification: false,
    clarificationPrompt: undefined,
  });

  const missingAmount = normalizePendingAction({
    type: "transaction",
    transactionType: "expense",
    item: "Diesel",
  });
  assert.equal(missingAmount?.type, "transaction");
  if (missingAmount?.type === "transaction") {
    assert.equal(missingAmount.amount, null);
    assert.equal(missingAmount.needsClarification, true);
  }

  const rem = normalizePendingAction({
    type: "reminder",
    title: "Take BP medicine",
    dueAt: " 8:00 PM ",
    category: "unknown",
  });
  assert.deepEqual(rem, {
    type: "reminder",
    title: "Take BP medicine",
    dueAt: "8:00 PM",
    category: "reminder",
    needsClarification: false,
    clarificationPrompt: undefined,
  });
});
