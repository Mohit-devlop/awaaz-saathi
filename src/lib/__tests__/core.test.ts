import test from "node:test";
import assert from "node:assert/strict";
import { detectLanguage, isSpeechUnclear } from "../ai/language-detector.ts";
import {
  classifyGeminiError,
  isPlaceholderKey,
  redactSecrets,
} from "../ai/gemini-client.ts";
import { hashPassword, verifyPassword } from "../auth/password.ts";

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
  assert.equal(isPlaceholderKey("AIzaSyValidNonPlaceholderFormat12345"), false);
});

test("redactSecrets strips API keys from error messages", () => {
  const leaked = "Request failed for https://example.com?key=secret123 and AIzaSyD1234567890ABCDEFGHIJ";
  const safe = redactSecrets(leaked);
  assert.equal(safe.includes("secret123"), false);
  assert.equal(safe.includes("AIzaSyD1234567890ABCDEFGHIJ"), false);
});

test("classifyGeminiError maps invalid key, quota, network, and timeout errors", () => {
  assert.equal(classifyGeminiError(new Error("API_KEY_INVALID")).code, "INVALID_KEY");
  assert.equal(classifyGeminiError(new Error("429 RESOURCE_EXHAUSTED quota")).code, "QUOTA_EXCEEDED");
  assert.equal(classifyGeminiError(new Error("fetch failed ENOTFOUND")).code, "NETWORK_ERROR");
  const abortErr = new Error("Aborted");
  abortErr.name = "AbortError";
  assert.equal(classifyGeminiError(abortErr).code, "TIMEOUT");
});
