export interface RateLimitDecision {
  allowed: boolean;
  retryAfterSeconds: number;
  remainingAttempts: number;
}

interface BucketEntry {
  count: number;
  windowStart: number;
  blockedUntil: number;
}

const LOGIN_WINDOW_MS = 15 * 60 * 1000; // 15 minutes
const LOGIN_MAX_FAILURES = 5;
const LOGIN_LOCKOUT_MS = 15 * 60 * 1000; // 15 minutes lockout after 5 failures

const IP_BURST_WINDOW_MS = 15 * 60 * 1000;
const IP_BURST_MAX_REQUESTS = 25;

const globalRateStore = globalThis as unknown as {
  __awaazAuthRateLimitStore?: Map<string, BucketEntry>;
};

function getStore(): Map<string, BucketEntry> {
  if (!globalRateStore.__awaazAuthRateLimitStore) {
    globalRateStore.__awaazAuthRateLimitStore = new Map<string, BucketEntry>();
  }
  const store = globalRateStore.__awaazAuthRateLimitStore;
  // Prune expired buckets lazily so memory stays bounded
  if (store.size > 2000) {
    const now = Date.now();
    for (const [key, entry] of store.entries()) {
      if (entry.blockedUntil <= now && now - entry.windowStart > LOGIN_WINDOW_MS) {
        store.delete(key);
      }
    }
  }
  return store;
}

export function extractClientIp(headers: { get(name: string): string | null }): string {
  const forwardedFor = headers.get("x-forwarded-for");
  if (forwardedFor) {
    const first = forwardedFor.split(",")[0]?.trim();
    if (first) return first;
  }
  const realIp = headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;
  return "unknown-ip";
}

function getActiveEntry(
  store: Map<string, BucketEntry>,
  key: string,
  windowMs: number,
  now: number
): BucketEntry | null {
  const entry = store.get(key);
  if (!entry) return null;
  if (entry.blockedUntil > now) return entry;
  if (now - entry.windowStart > windowMs) {
    store.delete(key);
    return null;
  }
  return entry;
}

export function checkLoginRateLimit(
  ip: string,
  email: string,
  now = Date.now()
): RateLimitDecision {
  const store = getStore();
  const normalizedEmail = email.trim().toLowerCase();
  const pairKey = `login:pair:${ip}:${normalizedEmail}`;
  const emailKey = `login:email:${normalizedEmail}`;
  const ipKey = `auth:ip:${ip}`;

  const ipEntry = getActiveEntry(store, ipKey, IP_BURST_WINDOW_MS, now);
  if (ipEntry && ipEntry.blockedUntil > now) {
    return {
      allowed: false,
      retryAfterSeconds: Math.max(1, Math.ceil((ipEntry.blockedUntil - now) / 1000)),
      remainingAttempts: 0,
    };
  }

  for (const key of [pairKey, emailKey]) {
    const entry = getActiveEntry(store, key, LOGIN_WINDOW_MS, now);
    if (entry && entry.blockedUntil > now) {
      return {
        allowed: false,
        retryAfterSeconds: Math.max(1, Math.ceil((entry.blockedUntil - now) / 1000)),
        remainingAttempts: 0,
      };
    }
  }

  const pairCount = getActiveEntry(store, pairKey, LOGIN_WINDOW_MS, now)?.count ?? 0;
  const emailCount = getActiveEntry(store, emailKey, LOGIN_WINDOW_MS, now)?.count ?? 0;
  const worstCount = Math.max(pairCount, emailCount);

  return {
    allowed: true,
    retryAfterSeconds: 0,
    remainingAttempts: Math.max(0, LOGIN_MAX_FAILURES - worstCount),
  };
}

export function recordFailedLoginAttempt(
  ip: string,
  email: string,
  now = Date.now()
): RateLimitDecision {
  const store = getStore();
  const normalizedEmail = email.trim().toLowerCase();
  const keys = [
    { key: `login:pair:${ip}:${normalizedEmail}`, max: LOGIN_MAX_FAILURES, windowMs: LOGIN_WINDOW_MS, lockMs: LOGIN_LOCKOUT_MS },
    { key: `login:email:${normalizedEmail}`, max: LOGIN_MAX_FAILURES * 2, windowMs: LOGIN_WINDOW_MS, lockMs: LOGIN_LOCKOUT_MS },
    { key: `auth:ip:${ip}`, max: IP_BURST_MAX_REQUESTS, windowMs: IP_BURST_WINDOW_MS, lockMs: LOGIN_LOCKOUT_MS },
  ];

  let blockedRetry = 0;
  let minRemaining = LOGIN_MAX_FAILURES;

  for (const cfg of keys) {
    const existing = getActiveEntry(store, cfg.key, cfg.windowMs, now);
    const nextCount = (existing?.count ?? 0) + 1;
    const windowStart = existing?.windowStart ?? now;
    const blockedUntil =
      nextCount >= cfg.max ? Math.max(existing?.blockedUntil ?? 0, now + cfg.lockMs) : existing?.blockedUntil ?? 0;

    store.set(cfg.key, {
      count: nextCount,
      windowStart,
      blockedUntil,
    });

    if (blockedUntil > now) {
      blockedRetry = Math.max(blockedRetry, Math.ceil((blockedUntil - now) / 1000));
    }
    if (cfg.key.startsWith("login:pair:")) {
      minRemaining = Math.max(0, cfg.max - nextCount);
    }
  }

  return {
    allowed: blockedRetry === 0,
    retryAfterSeconds: blockedRetry,
    remainingAttempts: blockedRetry > 0 ? 0 : minRemaining,
  };
}

export function clearLoginFailures(ip: string, email: string): void {
  const store = getStore();
  const normalizedEmail = email.trim().toLowerCase();
  store.delete(`login:pair:${ip}:${normalizedEmail}`);
  store.delete(`login:email:${normalizedEmail}`);
}

export function checkAuthIpBurst(ip: string, now = Date.now()): RateLimitDecision {
  const store = getStore();
  const ipKey = `auth:ip:${ip}`;
  const existing = getActiveEntry(store, ipKey, IP_BURST_WINDOW_MS, now);
  if (existing && existing.blockedUntil > now) {
    return {
      allowed: false,
      retryAfterSeconds: Math.max(1, Math.ceil((existing.blockedUntil - now) / 1000)),
      remainingAttempts: 0,
    };
  }
  const nextCount = (existing?.count ?? 0) + 1;
  const blockedUntil = nextCount > IP_BURST_MAX_REQUESTS ? now + LOGIN_LOCKOUT_MS : 0;
  store.set(ipKey, {
    count: nextCount,
    windowStart: existing?.windowStart ?? now,
    blockedUntil,
  });
  if (blockedUntil > now) {
    return {
      allowed: false,
      retryAfterSeconds: Math.ceil((blockedUntil - now) / 1000),
      remainingAttempts: 0,
    };
  }
  return {
    allowed: true,
    retryAfterSeconds: 0,
    remainingAttempts: Math.max(0, IP_BURST_MAX_REQUESTS - nextCount),
  };
}

export function resetRateLimiterForTests(): void {
  getStore().clear();
}
