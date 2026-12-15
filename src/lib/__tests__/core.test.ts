import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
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
import { validatePasswordStrength } from "../auth/password-policy.ts";
import {
  checkLoginRateLimit,
  clearLoginFailures,
  recordFailedLoginAttempt,
  resetRateLimiterForTests,
} from "../auth/rate-limit.ts";
import { normalizePendingAction } from "../ai/pending-action.ts";
import { formatCurrentIstContext } from "../ai/date-context.ts";
import {
  DatabaseServiceError,
  dbRepo,
  getDatabaseProviderName,
  isDatabaseConfiguredForRuntime,
  isPostgresConfigured,
  isSupabaseConfigured,
  normalizePostgresConnectionString,
  verifyDatabaseConnectivity,
} from "../db/database.ts";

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

test("database provider detects Vercel serverless missing DB config honestly", async () => {
  const prevVercel = process.env.VERCEL;
  const prevDbUrl = process.env.DATABASE_URL;
  const prevPgUrl = process.env.POSTGRES_URL;
  const prevUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const prevKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  try {
    process.env.VERCEL = "1";
    delete process.env.DATABASE_URL;
    delete process.env.POSTGRES_URL;
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;

    assert.equal(isPostgresConfigured(), false);
    assert.equal(isSupabaseConfigured(), false);
    assert.equal(getDatabaseProviderName(), "sqlite");
    assert.equal(isDatabaseConfiguredForRuntime(), false);

    await assert.rejects(
      () => dbRepo.getUserAuthByEmail("test@example.com"),
      (err: unknown) =>
        err instanceof DatabaseServiceError &&
        err.code === "DB_NOT_CONFIGURED" &&
        err.statusCode === 503
    );

    process.env.DATABASE_URL = "postgresql://user:pass@ep-demo.aws.neon.tech/neondb?sslmode=require";
    assert.equal(isPostgresConfigured(), true);
    assert.equal(getDatabaseProviderName(), "postgres");
    assert.equal(isDatabaseConfiguredForRuntime(), true);
  } finally {
    if (prevVercel === undefined) delete process.env.VERCEL;
    else process.env.VERCEL = prevVercel;
    if (prevDbUrl === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = prevDbUrl;
    if (prevPgUrl === undefined) delete process.env.POSTGRES_URL;
    else process.env.POSTGRES_URL = prevPgUrl;
    if (prevUrl === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    else process.env.NEXT_PUBLIC_SUPABASE_URL = prevUrl;
    if (prevKey === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    else process.env.SUPABASE_SERVICE_ROLE_KEY = prevKey;
  }
});

test("Supabase backend handles registration, duplicate email, schema missing, auth failure, and unreachable DB", async () => {
  const prevDbUrl = process.env.DATABASE_URL;
  const prevPgUrl = process.env.POSTGRES_URL;
  const prevUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const prevKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const origFetch = globalThis.fetch;

  try {
    delete process.env.DATABASE_URL;
    delete process.env.POSTGRES_URL;
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://demo-project.supabase.co";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.testkey";

    assert.equal(isSupabaseConfigured(), true);
    assert.equal(getDatabaseProviderName(), "supabase");
    assert.equal(isDatabaseConfiguredForRuntime(), true);

    // 1. Successful user creation + lookup
    globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
      const target = String(url);
      if (target.includes("/rest/v1/users") && init?.method === "POST") {
        const body = JSON.parse(String(init.body)) as Record<string, unknown>;
        return new Response(JSON.stringify([body]), {
          status: 201,
          headers: { "Content-Type": "application/json" },
        });
      }
      return new Response(JSON.stringify([]), { status: 200 });
    }) as typeof fetch;

    const created = await dbRepo.createUser({
      name: "Mohit Patel",
      email: "mohit@example.com",
      passwordHash: hashPassword("Saathi@123"),
      category: "farmer",
      preferredLanguage: "gu",
      location: "Surat",
    });
    assert.equal(created.email, "mohit@example.com");
    assert.equal(created.category, "farmer");
    assert.equal(created.preferredLanguage, "gu");
    assert.equal(created.location, "Surat");

    // 2. Duplicate email conflict (23505)
    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ code: "23505", message: "duplicate key value" }), {
        status: 409,
      })) as typeof fetch;

    await assert.rejects(
      () =>
        dbRepo.createUser({
          name: "Mohit",
          email: "mohit@example.com",
          passwordHash: hashPassword("Saathi@123"),
        }),
      (err: unknown) =>
        err instanceof DatabaseServiceError &&
        err.code === "DUPLICATE_EMAIL" &&
        err.statusCode === 409
    );

    // 3. Missing schema (PGRST205)
    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ code: "PGRST205", message: "Could not find the table" }), {
        status: 404,
      })) as typeof fetch;

    const schemaCheck = await verifyDatabaseConnectivity();
    assert.equal(schemaCheck.ready, false);
    assert.ok(schemaCheck.error?.includes("supabase/schema.sql"));

    // 4. Invalid service role key (401)
    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ message: "Invalid API key" }), { status: 401 })) as typeof fetch;

    await assert.rejects(
      () => dbRepo.getUserAuthByEmail("mohit@example.com"),
      (err: unknown) =>
        err instanceof DatabaseServiceError &&
        err.code === "DB_AUTH_FAILED" &&
        err.statusCode === 503
    );

    // 5. Network failure
    globalThis.fetch = (async () => {
      throw new Error("fetch failed ENOTFOUND");
    }) as typeof fetch;

    await assert.rejects(
      () => dbRepo.getUserAuthByEmail("mohit@example.com"),
      (err: unknown) =>
        err instanceof DatabaseServiceError &&
        err.code === "DB_UNREACHABLE" &&
        err.statusCode === 503
    );
  } finally {
    globalThis.fetch = origFetch;
    if (prevDbUrl === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = prevDbUrl;
    if (prevPgUrl === undefined) delete process.env.POSTGRES_URL;
    else process.env.POSTGRES_URL = prevPgUrl;
    if (prevUrl === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    else process.env.NEXT_PUBLIC_SUPABASE_URL = prevUrl;
    if (prevKey === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    else process.env.SUPABASE_SERVICE_ROLE_KEY = prevKey;
  }
});

test("normalizePostgresConnectionString escapes @ inside password without breaking clean URIs", () => {
  assert.equal(
    normalizePostgresConnectionString(
      "postgresql://postgres.ref:My@Pass@aws-1.pooler.supabase.com:6543/postgres"
    ),
    "postgresql://postgres.ref:My%40Pass@aws-1.pooler.supabase.com:6543/postgres"
  );
  assert.equal(
    normalizePostgresConnectionString(
      "postgresql://postgres.ref:My%40Pass@aws-1.pooler.supabase.com:6543/postgres"
    ),
    "postgresql://postgres.ref:My%40Pass@aws-1.pooler.supabase.com:6543/postgres"
  );
});

test("formatCurrentIstContext returns accurate IST weekday in English, Hindi, and Gujarati", () => {
  // 2026-12-03T08:03:00+05:30 is Thursday (Guruvar)
  const thursday = new Date("2026-12-03T08:03:00+05:30");
  const formatted = formatCurrentIstContext(thursday);
  assert.ok(formatted.includes("Thursday"));
  assert.ok(formatted.includes("3 December 2026"));
  assert.ok(formatted.includes("ગુરુવાર"));
  assert.ok(formatted.includes("गुरुवार"));
});

test("hashPassword uses versioned scrypt format and verifies legacy hashes safely", () => {
  const v2Hash = hashPassword("StrongPass@2026");
  assert.ok(v2Hash.startsWith("scrypt$32768$8$1$"));
  assert.equal(verifyPassword("StrongPass@2026", v2Hash), true);
  assert.equal(verifyPassword("WrongPass@2026", v2Hash), false);
  assert.equal(verifyPassword("x".repeat(200), v2Hash), false);

  // Backwards compatibility with legacy salt:hex format
  const legacySalt = "0123456789abcdef0123456789abcdef";
  const legacyDerived = crypto.scryptSync("Legacy@123", legacySalt, 64).toString("hex");
  assert.equal(verifyPassword("Legacy@123", `${legacySalt}:${legacyDerived}`), true);
  assert.equal(verifyPassword("Wrong@123", `${legacySalt}:${legacyDerived}`), false);
});

test("validatePasswordStrength enforces strong rules and rejects common or personal passwords", () => {
  assert.equal(validatePasswordStrength("123456").valid, false);
  assert.equal(validatePasswordStrength("password123").valid, false);
  assert.equal(validatePasswordStrength("lowercase1").valid, false);
  assert.equal(validatePasswordStrength("NoDigitsHere").valid, false);
  assert.equal(
    validatePasswordStrength("Mohit@2026", { name: "Mohit Sadhu", email: "mohit@example.com" }).valid,
    false
  );
  const strong = validatePasswordStrength("Awaaz#2026X", {
    name: "Mohit Sadhu",
    email: "mohit@example.com",
  });
  assert.equal(strong.valid, true);
  assert.ok(strong.score >= 3);
});

test("login rate limiter locks out after 5 failed attempts and clears on success", () => {
  resetRateLimiterForTests();
  const ip = "203.0.113.10";
  const email = "farmer@example.com";
  const t0 = 1_700_000_000_000;

  assert.equal(checkLoginRateLimit(ip, email, t0).allowed, true);
  for (let i = 0; i < 4; i++) {
    const res = recordFailedLoginAttempt(ip, email, t0 + i * 1000);
    assert.equal(res.allowed, true);
  }
  const fifth = recordFailedLoginAttempt(ip, email, t0 + 5000);
  assert.equal(fifth.allowed, false);
  assert.ok(fifth.retryAfterSeconds > 0);

  const blocked = checkLoginRateLimit(ip, email, t0 + 6000);
  assert.equal(blocked.allowed, false);
  assert.ok(blocked.retryAfterSeconds > 0);

  clearLoginFailures(ip, email);
  assert.equal(checkLoginRateLimit(ip, email, t0 + 7000).allowed, true);
});
