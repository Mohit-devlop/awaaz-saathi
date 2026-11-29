import type { LanguageCode } from "@/types";

export interface LanguageDetectionResult {
  primaryCode: LanguageCode;
  primaryLabel: string;
  detectedLanguages: string[];
  isCodeSwitched: boolean;
  ttsBcp47: string;
}

const SCRIPT_PATTERNS: { code: LanguageCode; label: string; bcp47: string; regex: RegExp }[] = [
  { code: "gu", label: "Gujarati", bcp47: "gu-IN", regex: /[\u0A80-\u0AFF]/g },
  { code: "hi", label: "Hindi/Devanagari", bcp47: "hi-IN", regex: /[\u0900-\u097F]/g },
  { code: "ta", label: "Tamil", bcp47: "ta-IN", regex: /[\u0B80-\u0BFF]/g },
  { code: "te", label: "Telugu", bcp47: "te-IN", regex: /[\u0C00-\u0C7F]/g },
  { code: "bn", label: "Bengali", bcp47: "bn-IN", regex: /[\u0980-\u09FF]/g },
  { code: "kn", label: "Kannada", bcp47: "kn-IN", regex: /[\u0C80-\u0CFF]/g },
  { code: "pa", label: "Punjabi", bcp47: "pa-IN", regex: /[\u0A00-\u0A7F]/g },
  { code: "ml", label: "Malayalam", bcp47: "ml-IN", regex: /[\u0D00-\u0D7F]/g },
];

const ROMANIZED_HINDI_WORDS = new Set([
  "aaj", "kal", "kya", "kaise", "kaisa", "rahega", "mein", "me", "hai", "hain", "hui", "hua",
  "rupaye", "rupaiye", "kitna", "kitne", "batao", "batayein", "madad", "meri", "mera", "mere",
  "fasal", "peele", "daag", "yojana", "dawai", "raat", "subah", "baje", "kharch", "sale",
  "kahan", "kab", "kyon", "samajh", "nahi", "kijiye", "namaste", "kripya", "chahiye", "karo",
  "lagao", "likho", "bhai", "behen", "dukan", "mandi", "bhav", "gehu", "chawal", "kapas",
  "ke", "ki", "ka", "aur", "par", "se", "ko", "ne", "bhi", "toh", "wala", "baare",
]);

const ROMANIZED_GUJARATI_WORDS = new Set([
  "kem", "chhe", "che", "chho", "tame", "ame", "mara", "maru", "mari", "dukan", "ma", "nu",
  "na", "ni", "kharch", "lakhjo", "kale", "aavtikale", "havaman", "ketla", "ketlu", "khot",
  "khedut", "pak", "saro", "nathi", "aapo", "janavo", "vat", "karo", "su", "shu", "kyare",
  "kya", "aaje", "pachi", "bhai", "ben", "vadil", "sarkari", "rupia", "rupiya",
]);

const ROMANIZED_MARATHI_WORDS = new Set([
  "udya", "paus", "padel", "ka", "kasa", "aahe", "maza", "mazi", "sheth", "sheti", "pik",
  "bazaar", "bhav", "krupaya", "madat", "kara", "kiti", "kay", "aata", "aaj", "tumhi",
]);

const ENGLISH_ANCHOR_WORDS = new Set([
  "weather", "tomorrow", "today", "scheme", "government", "explain", "gujarati", "hindi",
  "english", "please", "tell", "me", "what", "how", "when", "price", "market", "shop",
  "sale", "expense", "order", "reminder", "medicine", "doctor", "crop", "disease", "help",
  "can", "you", "this", "the", "is", "in", "for", "about", "check", "update",
]);

export function detectLanguage(text: string, hint: LanguageCode = "auto"): LanguageDetectionResult {
  const cleaned = text.trim();
  if (!cleaned) {
    return {
      primaryCode: hint === "auto" ? "hi" : hint,
      primaryLabel: "Hindi",
      detectedLanguages: ["Hindi"],
      isCodeSwitched: false,
      ttsBcp47: "hi-IN",
    };
  }

  const found: { code: LanguageCode; label: string; bcp47: string; count: number }[] = [];

  for (const script of SCRIPT_PATTERNS) {
    const matches = cleaned.match(script.regex);
    if (matches && matches.length > 0) {
      found.push({
        code: script.code,
        label: script.label,
        bcp47: script.bcp47,
        count: matches.length,
      });
    }
  }

  // Tokenize Latin words to check English / Hinglish / Gujlish / Marathi Romanized
  const latinTokens = cleaned
    .toLowerCase()
    .replace(/[^a-z\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean);

  let hiHits = 0;
  let guHits = 0;
  let mrHits = 0;
  let enHits = 0;

  for (const token of latinTokens) {
    if (ROMANIZED_HINDI_WORDS.has(token)) hiHits++;
    if (ROMANIZED_GUJARATI_WORDS.has(token)) guHits++;
    if (ROMANIZED_MARATHI_WORDS.has(token)) mrHits++;
    if (ENGLISH_ANCHOR_WORDS.has(token)) enHits++;
  }

  const detectedLabels = new Set<string>(found.map((f) => f.label));
  if (hiHits >= 2 || (hiHits >= 1 && latinTokens.length <= 6)) detectedLabels.add("Hindi (Hinglish)");
  if (guHits >= 2 || (guHits >= 1 && (cleaned.toLowerCase().includes("chhe") || cleaned.toLowerCase().includes("lakhjo")))) {
    detectedLabels.add("Gujarati (Romanized)");
  }
  if (mrHits >= 2) detectedLabels.add("Marathi (Romanized)");
  if (enHits >= 1 && latinTokens.length >= 2) detectedLabels.add("English");

  // Prioritize native script if strong
  found.sort((a, b) => b.count - a.count);
  if (found.length > 0) {
    // Handle Devanagari Marathi vs Hindi hint
    let primary = found[0];
    if (primary.code === "hi" && hint === "mr") {
      primary = { code: "mr", label: "Marathi", bcp47: "mr-IN", count: primary.count };
    }
    const labels = Array.from(detectedLabels);
    return {
      primaryCode: primary.code,
      primaryLabel: primary.label,
      detectedLanguages: labels.length > 0 ? labels : [primary.label],
      isCodeSwitched: labels.length > 1,
      ttsBcp47: primary.bcp47,
    };
  }

  // Check Romanized dominant language
  if (guHits > hiHits && guHits >= 2) {
    const labels = Array.from(detectedLabels);
    return {
      primaryCode: "gu",
      primaryLabel: "Gujarati (Romanized)",
      detectedLanguages: labels,
      isCodeSwitched: labels.length > 1,
      ttsBcp47: "gu-IN",
    };
  }

  if (mrHits > hiHits && mrHits >= 2) {
    const labels = Array.from(detectedLabels);
    return {
      primaryCode: "mr",
      primaryLabel: "Marathi (Romanized)",
      detectedLanguages: labels,
      isCodeSwitched: labels.length > 1,
      ttsBcp47: "mr-IN",
    };
  }

  if (hiHits >= 1) {
    const labels = Array.from(detectedLabels);
    return {
      primaryCode: "hi",
      primaryLabel: enHits >= 1 ? "Hinglish (Hindi + English)" : "Hindi (Romanized)",
      detectedLanguages: labels,
      isCodeSwitched: labels.length > 1,
      ttsBcp47: "hi-IN",
    };
  }

  if (hint !== "auto") {
    const labels = Array.from(detectedLabels);
    return {
      primaryCode: hint,
      primaryLabel: hint === "en" ? "English" : hint.toUpperCase(),
      detectedLanguages: labels.length > 0 ? labels : ["English"],
      isCodeSwitched: labels.length > 1,
      ttsBcp47: hint === "en" ? "en-IN" : `${hint}-IN`,
    };
  }

  return {
    primaryCode: "en",
    primaryLabel: "English",
    detectedLanguages: ["English"],
    isCodeSwitched: false,
    ttsBcp47: "en-IN",
  };
}

/**
 * Checks whether voice input is too noisy, empty, or garbled.
 * Note: Web Speech API often reports 0.25-0.45 confidence on Indian regional languages
 * even when the transcript is accurate, so valid multi-character transcripts are preserved
 * unless confidence is extremely low (< 0.15).
 */
export function isSpeechUnclear(transcript: string, confidence?: number): boolean {
  const trimmed = transcript.trim();
  if (!trimmed || trimmed.length < 2) return true;
  // Reject strings with no letters or numbers in any Unicode script
  if (!/[\p{L}\p{N}]/u.test(trimmed)) return true;

  const words = trimmed.split(/\s+/).filter(Boolean);
  if (words.length === 1 && words[0].length <= 1) return true;

  if (typeof confidence === "number" && confidence > 0 && confidence < 0.15) {
    return true;
  }
  return false;
}
