import crypto from "node:crypto";
import { MAX_PASSWORD_LENGTH } from "./password-policy.ts";

const SCRYPT_N = 32768; // Stronger work factor than Node default (16384)
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const SCRYPT_KEYLEN = 64;
const SCRYPT_MAXMEM = 64 * 1024 * 1024;

// Precomputed dummy salt for constant-time missing-user login checks
const DUMMY_SALT = "a3f9c02e4b7d8105a3f9c02e4b7d8105";

export function hashPassword(password: string): string {
  if (!password || password.length > MAX_PASSWORD_LENGTH) {
    throw new Error(`Password length must be between 1 and ${MAX_PASSWORD_LENGTH} characters.`);
  }
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto
    .scryptSync(password, salt, SCRYPT_KEYLEN, {
      N: SCRYPT_N,
      r: SCRYPT_R,
      p: SCRYPT_P,
      maxmem: SCRYPT_MAXMEM,
    })
    .toString("hex");
  return `scrypt$${SCRYPT_N}$${SCRYPT_R}$${SCRYPT_P}$${salt}$${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  if (!password || password.length > MAX_PASSWORD_LENGTH || !storedHash) {
    return false;
  }

  // Modern versioned format: scrypt$N$r$p$salt$keyHex
  if (storedHash.startsWith("scrypt$")) {
    const parts = storedHash.split("$");
    if (parts.length !== 6) return false;
    const N = Number(parts[1]);
    const r = Number(parts[2]);
    const p = Number(parts[3]);
    const salt = parts[4];
    const keyHex = parts[5];
    if (
      !Number.isInteger(N) ||
      !Number.isInteger(r) ||
      !Number.isInteger(p) ||
      N < 16384 ||
      N > 131072 ||
      !salt ||
      !keyHex
    ) {
      return false;
    }
    const keyBuf = Buffer.from(keyHex, "hex");
    if (keyBuf.length === 0) return false;
    const derivedBuf = crypto.scryptSync(password, salt, keyBuf.length, {
      N,
      r,
      p,
      maxmem: SCRYPT_MAXMEM,
    });
    if (keyBuf.length !== derivedBuf.length) return false;
    return crypto.timingSafeEqual(keyBuf, derivedBuf);
  }

  // Legacy format backwards compatibility: salt:keyHex
  const [salt, keyHex] = storedHash.split(":");
  if (!salt || !keyHex) return false;
  const keyBuf = Buffer.from(keyHex, "hex");
  if (keyBuf.length === 0) return false;
  const derivedBuf = crypto.scryptSync(password, salt, keyBuf.length);
  if (keyBuf.length !== derivedBuf.length) return false;
  return crypto.timingSafeEqual(keyBuf, derivedBuf);
}

/**
 * Burns identical scrypt CPU time when an email does not exist so attackers
 * cannot enumerate registered emails via response timing differences.
 */
export function burnDummyPasswordCheck(password: string): void {
  const safeInput = (password || "dummy").slice(0, MAX_PASSWORD_LENGTH);
  crypto.scryptSync(safeInput, DUMMY_SALT, SCRYPT_KEYLEN, {
    N: SCRYPT_N,
    r: SCRYPT_R,
    p: SCRYPT_P,
    maxmem: SCRYPT_MAXMEM,
  });
}
