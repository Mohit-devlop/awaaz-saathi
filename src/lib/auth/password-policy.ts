export const MIN_PASSWORD_LENGTH = 8;
export const MAX_PASSWORD_LENGTH = 128;

const COMMON_WEAK_PASSWORDS = new Set([
  "123456",
  "1234567",
  "12345678",
  "123456789",
  "1234567890",
  "password",
  "password1",
  "password123",
  "qwerty123",
  "qwertyuiop",
  "admin123",
  "welcome1",
  "india123",
  "awaazsaathi",
  "saathi123",
  "abc12345",
  "11111111",
  "00000000",
]);

export interface PasswordValidationResult {
  valid: boolean;
  score: 0 | 1 | 2 | 3 | 4;
  label: "Too weak" | "Weak" | "Fair" | "Strong" | "Very strong";
  errors: string[];
  checks: {
    minLength: boolean;
    hasLower: boolean;
    hasUpper: boolean;
    hasNumberOrSymbol: boolean;
    notCommon: boolean;
  };
}

export function validatePasswordStrength(
  password: string,
  context?: { email?: string; name?: string }
): PasswordValidationResult {
  const errors: string[] = [];
  const raw = password || "";
  const lowerTrimmed = raw.trim().toLowerCase();

  const minLength = raw.length >= MIN_PASSWORD_LENGTH;
  const maxLengthOk = raw.length <= MAX_PASSWORD_LENGTH;
  const hasLower = /[a-z]/.test(raw);
  const hasUpper = /[A-Z]/.test(raw);
  const hasNumber = /\d/.test(raw);
  const hasSymbol = /[^A-Za-z0-9\s]/.test(raw);
  const hasNumberOrSymbol = hasNumber || hasSymbol;

  let containsPersonalInfo = false;
  if (context?.email) {
    const emailLocal = context.email.trim().toLowerCase().split("@")[0] || "";
    if (emailLocal.length >= 3 && lowerTrimmed.includes(emailLocal)) {
      containsPersonalInfo = true;
    }
  }
  if (context?.name) {
    const nameTokens = context.name
      .trim()
      .toLowerCase()
      .split(/\s+/)
      .filter((t) => t.length >= 3);
    if (nameTokens.some((token) => lowerTrimmed.includes(token))) {
      containsPersonalInfo = true;
    }
  }

  const notCommon = !COMMON_WEAK_PASSWORDS.has(lowerTrimmed) && !containsPersonalInfo;

  if (!minLength) {
    errors.push(`Use at least ${MIN_PASSWORD_LENGTH} characters.`);
  }
  if (!maxLengthOk) {
    errors.push(`Password cannot exceed ${MAX_PASSWORD_LENGTH} characters.`);
  }
  if (!hasLower || !hasUpper) {
    errors.push("Include both uppercase (A-Z) and lowercase (a-z) letters.");
  }
  if (!hasNumberOrSymbol) {
    errors.push("Include at least one number (0-9) or special symbol (@, #, !).");
  }
  if (COMMON_WEAK_PASSWORDS.has(lowerTrimmed)) {
    errors.push("This password is too common and easy to guess.");
  } else if (containsPersonalInfo) {
    errors.push("Avoid using your name or email inside your password.");
  }

  let points = 0;
  if (minLength) points++;
  if (hasLower && hasUpper) points++;
  if (hasNumber) points++;
  if (hasSymbol || raw.length >= 12) points++;
  if (!notCommon || !maxLengthOk) points = Math.min(points, 1);

  const score = Math.min(4, Math.max(0, points)) as 0 | 1 | 2 | 3 | 4;
  const valid =
    minLength &&
    maxLengthOk &&
    hasLower &&
    hasUpper &&
    hasNumberOrSymbol &&
    notCommon;

  const label: PasswordValidationResult["label"] = !valid
    ? score <= 1
      ? "Too weak"
      : "Weak"
    : score >= 4
    ? "Very strong"
    : score === 3
    ? "Strong"
    : "Fair";

  return {
    valid,
    score,
    label,
    errors,
    checks: {
      minLength,
      hasLower,
      hasUpper,
      hasNumberOrSymbol,
      notCommon,
    },
  };
}
