import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import type { DatabaseSync as SqliteDatabaseSync } from "node:sqlite";
import type { Pool as PgPool } from "pg";
import type {
  BusinessTransaction,
  ChatMessage,
  ConversationSummary,
  LanguageCode,
  ModuleId,
  NoiseEnvironment,
  PendingAction,
  ReminderItem,
  UserCategory,
  UserProfile,
} from "@/types";

let dbInstance: SqliteDatabaseSync | null = null;
const globalForPg = globalThis as unknown as {
  __awaazPgPool?: PgPool;
  __awaazPgConnStr?: string;
  __awaazPgSchemaReady?: Promise<void>;
};

const POSTGRES_SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  username TEXT UNIQUE,
  email TEXT UNIQUE,
  phone TEXT,
  password_hash TEXT,
  is_guest BOOLEAN NOT NULL DEFAULT FALSE,
  category TEXT NOT NULL DEFAULT 'citizen',
  preferred_language TEXT NOT NULL DEFAULT 'auto',
  location TEXT NOT NULL DEFAULT 'Ahmedabad',
  large_text BOOLEAN NOT NULL DEFAULT FALSE,
  auto_speak BOOLEAN NOT NULL DEFAULT TRUE,
  continuous_listening BOOLEAN NOT NULL DEFAULT FALSE,
  noise_environment TEXT NOT NULL DEFAULT 'quiet',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE users ADD COLUMN IF NOT EXISTS username TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_username_lower ON users (LOWER(username));

CREATE TABLE IF NOT EXISTS conversations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  module_context TEXT NOT NULL DEFAULT 'assistant',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id UUID NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  role TEXT NOT NULL,
  content TEXT NOT NULL,
  detected_language TEXT,
  confidence DOUBLE PRECISION,
  module_context TEXT,
  pending_action_json JSONB,
  action_confirmed BOOLEAN NOT NULL DEFAULT FALSE,
  source_label TEXT,
  is_unclear_speech BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type TEXT NOT NULL CHECK (type IN ('sale', 'expense', 'order')),
  amount NUMERIC(12, 2) NOT NULL CHECK (amount > 0),
  item TEXT NOT NULL,
  customer_name TEXT,
  status TEXT NOT NULL DEFAULT 'completed',
  notes TEXT,
  confirmed_by_user BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS reminders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'reminder',
  due_at TEXT,
  completed BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
`;

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const PLACEHOLDER_URL_FRAGMENTS = [
  "your-project",
  "your_project",
  "replace-with",
  "example.supabase.co",
  "user:password@",
];

const PLACEHOLDER_KEY_FRAGMENTS = [
  "your_",
  "replace-with",
  "paste_your",
  "insert_your",
  "example",
];

export class DatabaseServiceError extends Error {
  code:
    | "DB_NOT_CONFIGURED"
    | "DB_SCHEMA_MISSING"
    | "DB_AUTH_FAILED"
    | "DB_UNREACHABLE"
    | "DUPLICATE_EMAIL"
    | "DB_ERROR";
  statusCode: number;
  userMessage: string;

  constructor(
    code: DatabaseServiceError["code"],
    statusCode: number,
    userMessage: string,
    internalDetail?: string
  ) {
    super(internalDetail || userMessage);
    this.name = "DatabaseServiceError";
    this.code = code;
    this.statusCode = statusCode;
    this.userMessage = userMessage;
  }
}

/**
 * Safely encodes unescaped '@' characters inside a PostgreSQL URI password
 * (e.g. postgresql://user:pass@123@host:6543/db -> pass%40123).
 */
export function normalizePostgresConnectionString(raw: string): string {
  const trimmed = raw.trim();
  const schemeMatch = trimmed.match(/^(postgres(?:ql)?:\/\/)(.+)$/i);
  if (!schemeMatch) return trimmed;

  const [, scheme, rest] = schemeMatch;
  const slashIdx = rest.search(/[/?#]/);
  const authority = slashIdx === -1 ? rest : rest.slice(0, slashIdx);
  const suffix = slashIdx === -1 ? "" : rest.slice(slashIdx);

  const lastAt = authority.lastIndexOf("@");
  if (lastAt === -1) return trimmed;

  const userinfo = authority.slice(0, lastAt);
  const host = authority.slice(lastAt + 1);
  const colonIdx = userinfo.indexOf(":");
  if (colonIdx === -1) return trimmed;

  const user = userinfo.slice(0, colonIdx);
  const pass = userinfo.slice(colonIdx + 1);
  if (!pass.includes("@")) return trimmed;

  const safePass = pass.replace(/@/g, "%40");
  return `${scheme}${user}:${safePass}@${host}${suffix}`;
}

function getPostgresConnectionString(): string | null {
  const raw = (
    process.env.DATABASE_URL ||
    process.env.POSTGRES_URL ||
    ""
  ).trim();
  if (!raw) return null;
  const lower = raw.toLowerCase();
  if (
    (!lower.startsWith("postgresql://") && !lower.startsWith("postgres://")) ||
    PLACEHOLDER_URL_FRAGMENTS.some((p) => lower.includes(p))
  ) {
    return null;
  }
  return normalizePostgresConnectionString(raw);
}

export function isPostgresConfigured(): boolean {
  return getPostgresConnectionString() !== null;
}

function getSupabaseConfig(): { url: string; serviceRoleKey: string } | null {
  const url = (
    process.env.NEXT_PUBLIC_SUPABASE_URL ||
    process.env.SUPABASE_URL ||
    ""
  )
    .trim()
    .replace(/\/+$/, "");
  const serviceRoleKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();

  if (!url || !serviceRoleKey) return null;

  const lowerUrl = url.toLowerCase();
  const lowerKey = serviceRoleKey.toLowerCase();
  if (
    (!lowerUrl.startsWith("https://") && !lowerUrl.startsWith("http://")) ||
    PLACEHOLDER_URL_FRAGMENTS.some((p) => lowerUrl.includes(p)) ||
    PLACEHOLDER_KEY_FRAGMENTS.some((p) => lowerKey.includes(p))
  ) {
    return null;
  }

  return { url, serviceRoleKey };
}

export function isSupabaseConfigured(): boolean {
  return getSupabaseConfig() !== null;
}

export function isServerlessRuntime(): boolean {
  return Boolean(
    process.env.VERCEL ||
      process.env.AWS_LAMBDA_FUNCTION_NAME ||
      process.env.NETLIFY
  );
}

export function getDatabaseProviderName(): "sqlite" | "supabase" | "postgres" {
  if (isPostgresConfigured()) return "postgres";
  if (isSupabaseConfigured()) return "supabase";
  return "sqlite";
}

export function isDatabaseConfiguredForRuntime(): boolean {
  if (isPostgresConfigured() || isSupabaseConfigured()) return true;
  if (isServerlessRuntime()) return false;
  return true;
}

function isValidUuid(value: string): boolean {
  return UUID_REGEX.test(value);
}

function toIsoString(val: unknown): string {
  if (val instanceof Date) return val.toISOString();
  return String(val ?? "");
}

function parsePendingActionValue(raw: unknown): PendingAction | null {
  if (!raw) return null;
  if (typeof raw === "string") {
    try {
      return JSON.parse(raw) as PendingAction;
    } catch {
      return null;
    }
  }
  if (typeof raw === "object") {
    return raw as PendingAction;
  }
  return null;
}

function mapUserRow(row: Record<string, unknown>): UserProfile {
  return {
    id: String(row.id),
    name: String(row.name),
    username: row.username ? String(row.username) : null,
    email: row.email ? String(row.email) : null,
    phone: row.phone ? String(row.phone) : null,
    isGuest: Boolean(row.is_guest),
    category: (row.category as UserCategory) || "citizen",
    preferredLanguage: (row.preferred_language as LanguageCode) || "auto",
    location: String(row.location || "Ahmedabad"),
    largeText: Boolean(row.large_text),
    autoSpeak: row.auto_speak === undefined ? true : Boolean(row.auto_speak),
    continuousListening: Boolean(row.continuous_listening),
    noiseEnvironment: (row.noise_environment as NoiseEnvironment) || "quiet",
    createdAt: toIsoString(row.created_at),
  };
}

function mapMessageRow(row: Record<string, unknown>): ChatMessage {
  return {
    id: String(row.id),
    conversationId: String(row.conversation_id),
    role: row.role as ChatMessage["role"],
    content: String(row.content),
    detectedLanguage: row.detected_language
      ? String(row.detected_language)
      : undefined,
    confidence: typeof row.confidence === "number" ? row.confidence : undefined,
    moduleContext: (row.module_context as ModuleId) || undefined,
    pendingAction: parsePendingActionValue(row.pending_action_json),
    actionConfirmed: Boolean(row.action_confirmed),
    sourceLabel: (row.source_label as ChatMessage["sourceLabel"]) || undefined,
    isUnclearSpeech: Boolean(row.is_unclear_speech),
    createdAt: toIsoString(row.created_at),
  };
}

function mapTransactionRow(row: Record<string, unknown>): BusinessTransaction {
  return {
    id: String(row.id),
    userId: String(row.user_id),
    type: row.type as BusinessTransaction["type"],
    amount: Number(row.amount),
    item: String(row.item),
    customerName: row.customer_name ? String(row.customer_name) : null,
    status: row.status as BusinessTransaction["status"],
    notes: row.notes ? String(row.notes) : null,
    confirmedByUser: Boolean(row.confirmed_by_user),
    createdAt: toIsoString(row.created_at),
  };
}

function mapReminderRow(row: Record<string, unknown>): ReminderItem {
  return {
    id: String(row.id),
    userId: String(row.user_id),
    title: String(row.title),
    kind: (row.kind as "reminder" | "task") || "reminder",
    dueAt: row.due_at ? String(row.due_at) : null,
    completed: Boolean(row.completed),
    createdAt: toIsoString(row.created_at),
  };
}

function classifyPgError(err: unknown): DatabaseServiceError {
  if (err instanceof DatabaseServiceError) return err;
  const pgErr = (err && typeof err === "object" ? err : {}) as {
    code?: string;
    message?: string;
  };
  const code = pgErr.code || "";
  const msg = String(pgErr.message || err || "").toLowerCase();

  if (code === "23505" || msg.includes("duplicate key")) {
    return new DatabaseServiceError(
      "DUPLICATE_EMAIL",
      409,
      "An account with this email already exists. Please sign in."
    );
  }
  if (code === "42P01" || msg.includes("does not exist")) {
    return new DatabaseServiceError(
      "DB_SCHEMA_MISSING",
      503,
      "Database tables are not initialized. Run supabase/schema.sql in your PostgreSQL SQL editor."
    );
  }
  if (code === "28P01" || code === "28000" || msg.includes("password authentication")) {
    return new DatabaseServiceError(
      "DB_AUTH_FAILED",
      503,
      "Database authentication failed. Verify DATABASE_URL credentials in Vercel."
    );
  }
  if (
    msg.includes("enotfound") ||
    msg.includes("econnrefused") ||
    msg.includes("etimedout") ||
    msg.includes("timeout")
  ) {
    return new DatabaseServiceError(
      "DB_UNREACHABLE",
      503,
      "Could not reach the PostgreSQL database. Verify DATABASE_URL and network access."
    );
  }

  return new DatabaseServiceError(
    "DB_ERROR",
    500,
    "Database request failed. Please try again shortly.",
    `PostgreSQL error ${code || "unknown"}`
  );
}

async function getPgPool(): Promise<PgPool> {
  const connStr = getPostgresConnectionString();
  if (!connStr) {
    throw new DatabaseServiceError(
      "DB_NOT_CONFIGURED",
      503,
      "DATABASE_URL is not configured."
    );
  }

  if (globalForPg.__awaazPgPool && globalForPg.__awaazPgConnStr === connStr) {
    return globalForPg.__awaazPgPool;
  }

  const { Pool } = await import("pg");
  const isLocal =
    connStr.includes("localhost") ||
    connStr.includes("127.0.0.1") ||
    connStr.includes("sslmode=disable");
  const strictSsl =
    connStr.includes("sslmode=verify-full") && !connStr.includes("pooler.supabase.com");

  const pool = new Pool({
    connectionString: connStr,
    max: 5,
    idleTimeoutMillis: 20000,
    connectionTimeoutMillis: 10000,
    ...(isLocal ? {} : { ssl: { rejectUnauthorized: strictSsl } }),
  });

  globalForPg.__awaazPgPool = pool;
  globalForPg.__awaazPgConnStr = connStr;
  globalForPg.__awaazPgSchemaReady = undefined;
  return pool;
}

async function ensurePgSchema(pool: PgPool): Promise<void> {
  if (!globalForPg.__awaazPgSchemaReady) {
    globalForPg.__awaazPgSchemaReady = pool
      .query(POSTGRES_SCHEMA_SQL)
      .then(() => undefined)
      .catch((err) => {
        globalForPg.__awaazPgSchemaReady = undefined;
        throw err;
      });
  }
  await globalForPg.__awaazPgSchemaReady;
}

async function pgQuery<T extends Record<string, unknown>>(
  sql: string,
  params: unknown[] = []
): Promise<T[]> {
  const pool = await getPgPool();
  try {
    const result = await pool.query<T>(sql, params);
    return result.rows;
  } catch (err) {
    const code = (err as { code?: string })?.code;
    if (code === "42P01" || code === "42703") {
      globalForPg.__awaazPgSchemaReady = undefined;
      try {
        await ensurePgSchema(pool);
        const retry = await pool.query<T>(sql, params);
        return retry.rows;
      } catch (retryErr) {
        throw classifyPgError(retryErr);
      }
    }
    throw classifyPgError(err);
  }
}

/**
 * Executes a Supabase PostgREST request using the server-side Service Role key.
 */
async function supabaseRequest<T>(
  tablePath: string,
  options: {
    method?: "GET" | "POST" | "PATCH" | "DELETE";
    body?: unknown;
    prefer?: string;
  } = {}
): Promise<T> {
  const cfg = getSupabaseConfig();
  if (!cfg) {
    throw new DatabaseServiceError(
      "DB_NOT_CONFIGURED",
      503,
      "Production database is not configured. Set DATABASE_URL (or NEXT_PUBLIC_SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY) in Vercel Environment Variables and run supabase/schema.sql."
    );
  }

  const headers: Record<string, string> = {
    apikey: cfg.serviceRoleKey,
    "Content-Type": "application/json",
  };
  if (!cfg.serviceRoleKey.startsWith("sb_secret_")) {
    headers.Authorization = `Bearer ${cfg.serviceRoleKey}`;
  }
  if (options.prefer) {
    headers.Prefer = options.prefer;
  }

  let res: Response;
  try {
    res = await fetch(`${cfg.url}/rest/v1/${tablePath}`, {
      method: options.method ?? "GET",
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      cache: "no-store",
    });
  } catch (err) {
    throw new DatabaseServiceError(
      "DB_UNREACHABLE",
      503,
      "Could not reach the production database. Verify NEXT_PUBLIC_SUPABASE_URL in Vercel.",
      err instanceof Error ? err.message : String(err)
    );
  }

  const rawText = await res.text();
  let parsed: unknown = null;
  if (rawText) {
    try {
      parsed = JSON.parse(rawText);
    } catch {
      parsed = null;
    }
  }

  if (!res.ok) {
    const errObj = (parsed && typeof parsed === "object" ? parsed : {}) as {
      code?: string;
      message?: string;
      details?: string;
    };
    const msg = `${errObj.code || ""} ${errObj.message || ""} ${errObj.details || ""} ${rawText}`.toLowerCase();

    if (res.status === 409 || errObj.code === "23505" || msg.includes("duplicate key")) {
      throw new DatabaseServiceError(
        "DUPLICATE_EMAIL",
        409,
        "An account with this email already exists. Please sign in."
      );
    }
    if (res.status === 401 || res.status === 403 || msg.includes("invalid api key")) {
      throw new DatabaseServiceError(
        "DB_AUTH_FAILED",
        503,
        "Database authentication failed. Verify SUPABASE_SERVICE_ROLE_KEY in Vercel Environment Variables."
      );
    }
    if (
      errObj.code === "PGRST205" ||
      errObj.code === "42P01" ||
      msg.includes("does not exist") ||
      msg.includes("could not find the table")
    ) {
      throw new DatabaseServiceError(
        "DB_SCHEMA_MISSING",
        503,
        "Database tables are not initialized. Run supabase/schema.sql in your Supabase SQL Editor."
      );
    }

    throw new DatabaseServiceError(
      "DB_ERROR",
      500,
      "Database request failed. Please try again shortly.",
      `Supabase HTTP ${res.status}: ${errObj.code || "unknown"}`
    );
  }

  return parsed as T;
}

async function getSqliteDb(): Promise<SqliteDatabaseSync> {
  if (dbInstance) return dbInstance;

  if (isServerlessRuntime()) {
    throw new DatabaseServiceError(
      "DB_NOT_CONFIGURED",
      503,
      "Production database is not configured. Local SQLite cannot persist on Vercel's read-only serverless filesystem. Configure DATABASE_URL (or NEXT_PUBLIC_SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY) in Vercel and run supabase/schema.sql."
    );
  }

  try {
    const dataDir = path.join(process.cwd(), "data");
    if (!fs.existsSync(dataDir)) {
      fs.mkdirSync(dataDir, { recursive: true });
    }

    const dbPath = path.join(dataDir, "awaaz-saathi.db");
    const { DatabaseSync } = await import("node:sqlite");
    const db = new DatabaseSync(dbPath);
    db.exec("PRAGMA journal_mode = WAL;");
    db.exec("PRAGMA foreign_keys = ON;");

    db.exec(`
      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        username TEXT UNIQUE,
        email TEXT UNIQUE,
        phone TEXT,
        password_hash TEXT,
        is_guest INTEGER NOT NULL DEFAULT 0,
        category TEXT NOT NULL DEFAULT 'citizen',
        preferred_language TEXT NOT NULL DEFAULT 'auto',
        location TEXT NOT NULL DEFAULT 'Ahmedabad',
        large_text INTEGER NOT NULL DEFAULT 0,
        auto_speak INTEGER NOT NULL DEFAULT 1,
        continuous_listening INTEGER NOT NULL DEFAULT 0,
        noise_environment TEXT NOT NULL DEFAULT 'quiet',
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS conversations (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        title TEXT NOT NULL,
        module_context TEXT NOT NULL DEFAULT 'assistant',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS messages (
        id TEXT PRIMARY KEY,
        conversation_id TEXT NOT NULL,
        role TEXT NOT NULL,
        content TEXT NOT NULL,
        detected_language TEXT,
        confidence REAL,
        module_context TEXT,
        pending_action_json TEXT,
        action_confirmed INTEGER NOT NULL DEFAULT 0,
        source_label TEXT,
        is_unclear_speech INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS transactions (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        type TEXT NOT NULL,
        amount REAL NOT NULL,
        item TEXT NOT NULL,
        customer_name TEXT,
        status TEXT NOT NULL DEFAULT 'completed',
        notes TEXT,
        confirmed_by_user INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS reminders (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        title TEXT NOT NULL,
        kind TEXT NOT NULL DEFAULT 'reminder',
        due_at TEXT,
        completed INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );
    `);
    try {
      db.exec("ALTER TABLE users ADD COLUMN username TEXT;");
    } catch {
      // Column already exists
    }
    db.exec("CREATE UNIQUE INDEX IF NOT EXISTS idx_users_username_lower ON users (LOWER(username));");

    dbInstance = db;
    return db;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes("EROFS") || msg.includes("READONLY") || msg.includes("EACCES")) {
      throw new DatabaseServiceError(
        "DB_NOT_CONFIGURED",
        503,
        "Filesystem is read-only. Configure DATABASE_URL (or Supabase) for production persistence.",
        msg
      );
    }
    throw new DatabaseServiceError(
      "DB_ERROR",
      500,
      "Could not initialize local database.",
      msg
    );
  }
}

export async function verifyDatabaseConnectivity(): Promise<{
  provider: "sqlite" | "supabase" | "postgres";
  ready: boolean;
  error?: string;
}> {
  const provider = getDatabaseProviderName();
  try {
    if (provider === "postgres") {
      await pgQuery("SELECT id FROM users LIMIT 1");
      return { provider: "postgres", ready: true };
    }
    if (provider === "supabase") {
      await supabaseRequest<unknown[]>("users?select=id&limit=1");
      return { provider: "supabase", ready: true };
    }
    await getSqliteDb();
    return { provider: "sqlite", ready: true };
  } catch (err) {
    return {
      provider,
      ready: false,
      error:
        err instanceof DatabaseServiceError
          ? err.userMessage
          : "Database connectivity check failed.",
    };
  }
}

export const dbRepo = {
  async createUser(input: {
    name: string;
    username?: string | null;
    email?: string | null;
    phone?: string | null;
    passwordHash?: string | null;
    isGuest?: boolean;
    category?: UserCategory;
    preferredLanguage?: LanguageCode;
    location?: string;
  }): Promise<UserProfile> {
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const category = input.category ?? "citizen";
    const largeText = category === "senior";
    const normalizedUsername = input.username ? input.username.trim().toLowerCase() : null;
    const normalizedEmail = input.email ? input.email.trim().toLowerCase() : null;
    const normalizedPhone = input.phone?.trim() ? input.phone.trim() : null;
    const normalizedLocation = input.location?.trim() || "Ahmedabad";

    if (isPostgresConfigured()) {
      const rows = await pgQuery<Record<string, unknown>>(
        `INSERT INTO users (
          id, name, username, email, phone, password_hash, is_guest, category,
          preferred_language, location, large_text, auto_speak,
          continuous_listening, noise_environment, created_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, true, false, 'quiet', $12)
        RETURNING *`,
        [
          id,
          input.name.trim(),
          normalizedUsername,
          normalizedEmail,
          normalizedPhone,
          input.passwordHash ?? null,
          Boolean(input.isGuest),
          category,
          input.preferredLanguage ?? "auto",
          normalizedLocation,
          largeText,
          now,
        ]
      );
      if (!rows[0]) {
        throw new DatabaseServiceError("DB_ERROR", 500, "Could not create user record.");
      }
      return mapUserRow(rows[0]);
    }

    if (isSupabaseConfigured()) {
      const rows = await supabaseRequest<Record<string, unknown>[]>("users", {
        method: "POST",
        prefer: "return=representation",
        body: {
          id,
          name: input.name.trim(),
          ...(normalizedUsername ? { username: normalizedUsername } : {}),
          email: normalizedEmail,
          phone: normalizedPhone,
          password_hash: input.passwordHash ?? null,
          is_guest: Boolean(input.isGuest),
          category,
          preferred_language: input.preferredLanguage ?? "auto",
          location: normalizedLocation,
          large_text: largeText,
          auto_speak: true,
          continuous_listening: false,
          noise_environment: "quiet",
          created_at: now,
        },
      });
      if (!rows || rows.length === 0) {
        throw new DatabaseServiceError(
          "DB_ERROR",
          500,
          "Could not create user record."
        );
      }
      return mapUserRow(rows[0]);
    }

    const db = await getSqliteDb();
    try {
      db.prepare(
        `INSERT INTO users (
          id, name, username, email, phone, password_hash, is_guest, category,
          preferred_language, location, large_text, auto_speak,
          continuous_listening, noise_environment, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 0, 'quiet', ?)`
      ).run(
        id,
        input.name.trim(),
        normalizedUsername,
        normalizedEmail,
        normalizedPhone,
        input.passwordHash ?? null,
        input.isGuest ? 1 : 0,
        category,
        input.preferredLanguage ?? "auto",
        normalizedLocation,
        largeText ? 1 : 0,
        now
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.toLowerCase().includes("unique")) {
        throw new DatabaseServiceError(
          "DUPLICATE_EMAIL",
          409,
          "An account with this email or username already exists. Please sign in."
        );
      }
      throw err;
    }

    const created = await this.getUserById(id);
    if (!created) {
      throw new DatabaseServiceError("DB_ERROR", 500, "Could not load created user.");
    }
    return created;
  },

  async getUserById(id: string): Promise<UserProfile | null> {
    if (isPostgresConfigured()) {
      if (!isValidUuid(id)) return null;
      const rows = await pgQuery<Record<string, unknown>>(
        "SELECT * FROM users WHERE id = $1 LIMIT 1",
        [id]
      );
      return rows[0] ? mapUserRow(rows[0]) : null;
    }

    if (isSupabaseConfigured()) {
      if (!isValidUuid(id)) return null;
      const rows = await supabaseRequest<Record<string, unknown>[]>(
        `users?id=eq.${encodeURIComponent(id)}&limit=1`
      );
      return rows[0] ? mapUserRow(rows[0]) : null;
    }

    const db = await getSqliteDb();
    const row = db.prepare("SELECT * FROM users WHERE id = ?").get(id) as
      | Record<string, unknown>
      | undefined;
    return row ? mapUserRow(row) : null;
  },

  async getUserAuthByEmail(
    email: string
  ): Promise<{ user: UserProfile; passwordHash: string | null } | null> {
    const normalized = email.trim().toLowerCase();

    if (isPostgresConfigured()) {
      const rows = await pgQuery<Record<string, unknown>>(
        "SELECT * FROM users WHERE LOWER(email) = $1 LIMIT 1",
        [normalized]
      );
      const row = rows[0];
      if (!row) return null;
      return {
        user: mapUserRow(row),
        passwordHash: row.password_hash ? String(row.password_hash) : null,
      };
    }

    if (isSupabaseConfigured()) {
      const rows = await supabaseRequest<Record<string, unknown>[]>(
        `users?email=eq.${encodeURIComponent(normalized)}&limit=1`
      );
      const row = rows[0];
      if (!row) return null;
      return {
        user: mapUserRow(row),
        passwordHash: row.password_hash ? String(row.password_hash) : null,
      };
    }

    const db = await getSqliteDb();
    const row = db
      .prepare("SELECT * FROM users WHERE LOWER(email) = ?")
      .get(normalized) as Record<string, unknown> | undefined;
    if (!row) return null;
    return {
      user: mapUserRow(row),
      passwordHash: row.password_hash ? String(row.password_hash) : null,
    };
  },

  async getUserAuthByIdentifier(
    identifier: string
  ): Promise<{ user: UserProfile; passwordHash: string | null } | null> {
    const normalized = identifier.trim().toLowerCase().replace(/^@/, "");
    if (!normalized) return null;

    if (isPostgresConfigured()) {
      const rows = await pgQuery<Record<string, unknown>>(
        "SELECT * FROM users WHERE LOWER(username) = $1 OR LOWER(email) = $1 LIMIT 1",
        [normalized]
      );
      const row = rows[0];
      if (!row) return null;
      return {
        user: mapUserRow(row),
        passwordHash: row.password_hash ? String(row.password_hash) : null,
      };
    }

    if (isSupabaseConfigured()) {
      const byUsername = normalized.includes("@")
        ? []
        : await supabaseRequest<Record<string, unknown>[]>(
            `users?username=eq.${encodeURIComponent(normalized)}&limit=1`
          );
      const row =
        byUsername[0] ||
        (
          await supabaseRequest<Record<string, unknown>[]>(
            `users?email=eq.${encodeURIComponent(normalized)}&limit=1`
          )
        )[0];
      if (!row) return null;
      return {
        user: mapUserRow(row),
        passwordHash: row.password_hash ? String(row.password_hash) : null,
      };
    }

    const db = await getSqliteDb();
    const row = db
      .prepare("SELECT * FROM users WHERE LOWER(username) = ? OR LOWER(email) = ? LIMIT 1")
      .get(normalized, normalized) as Record<string, unknown> | undefined;
    if (!row) return null;
    return {
      user: mapUserRow(row),
      passwordHash: row.password_hash ? String(row.password_hash) : null,
    };
  },

  async updateUserProfile(
    userId: string,
    updates: Partial<{
      name: string;
      category: UserCategory;
      preferredLanguage: LanguageCode;
      location: string;
      largeText: boolean;
      autoSpeak: boolean;
      continuousListening: boolean;
      noiseEnvironment: NoiseEnvironment;
    }>
  ): Promise<UserProfile | null> {
    const existing = await this.getUserById(userId);
    if (!existing) return null;

    const nextName =
      typeof updates.name === "string" && updates.name.trim()
        ? updates.name.trim()
        : existing.name;
    const nextLocation =
      typeof updates.location === "string" && updates.location.trim()
        ? updates.location.trim()
        : existing.location;
    const nextCategory = updates.category ?? existing.category;
    const nextLanguage = updates.preferredLanguage ?? existing.preferredLanguage;
    const nextLargeText = updates.largeText ?? existing.largeText;
    const nextAutoSpeak = updates.autoSpeak ?? existing.autoSpeak;
    const nextContinuous =
      updates.continuousListening ?? existing.continuousListening;
    const nextNoise = updates.noiseEnvironment ?? existing.noiseEnvironment;

    if (isPostgresConfigured()) {
      const rows = await pgQuery<Record<string, unknown>>(
        `UPDATE users SET
          name = $1,
          category = $2,
          preferred_language = $3,
          location = $4,
          large_text = $5,
          auto_speak = $6,
          continuous_listening = $7,
          noise_environment = $8
         WHERE id = $9
         RETURNING *`,
        [
          nextName,
          nextCategory,
          nextLanguage,
          nextLocation,
          nextLargeText,
          nextAutoSpeak,
          nextContinuous,
          nextNoise,
          userId,
        ]
      );
      return rows[0] ? mapUserRow(rows[0]) : null;
    }

    if (isSupabaseConfigured()) {
      const rows = await supabaseRequest<Record<string, unknown>[]>(
        `users?id=eq.${encodeURIComponent(userId)}`,
        {
          method: "PATCH",
          prefer: "return=representation",
          body: {
            name: nextName,
            category: nextCategory,
            preferred_language: nextLanguage,
            location: nextLocation,
            large_text: nextLargeText,
            auto_speak: nextAutoSpeak,
            continuous_listening: nextContinuous,
            noise_environment: nextNoise,
          },
        }
      );
      return rows[0] ? mapUserRow(rows[0]) : null;
    }

    const db = await getSqliteDb();
    db.prepare(
      `UPDATE users SET
        name = ?,
        category = ?,
        preferred_language = ?,
        location = ?,
        large_text = ?,
        auto_speak = ?,
        continuous_listening = ?,
        noise_environment = ?
       WHERE id = ?`
    ).run(
      nextName,
      nextCategory,
      nextLanguage,
      nextLocation,
      nextLargeText ? 1 : 0,
      nextAutoSpeak ? 1 : 0,
      nextContinuous ? 1 : 0,
      nextNoise,
      userId
    );

    return this.getUserById(userId);
  },

  async listConversations(userId: string): Promise<ConversationSummary[]> {
    if (isPostgresConfigured()) {
      if (!isValidUuid(userId)) return [];
      const rows = await pgQuery<Record<string, unknown>>(
        `SELECT c.id, c.title, c.module_context, c.updated_at,
                (SELECT COUNT(*) FROM messages m WHERE m.conversation_id = c.id) AS message_count
         FROM conversations c
         WHERE c.user_id = $1
         ORDER BY c.updated_at DESC
         LIMIT 30`,
        [userId]
      );
      return rows.map((r) => ({
        id: String(r.id),
        title: String(r.title),
        moduleContext: (r.module_context as ModuleId) || "assistant",
        updatedAt: toIsoString(r.updated_at),
        messageCount: Number(r.message_count ?? 0),
      }));
    }

    if (isSupabaseConfigured()) {
      if (!isValidUuid(userId)) return [];
      const rows = await supabaseRequest<Record<string, unknown>[]>(
        `conversations?user_id=eq.${encodeURIComponent(
          userId
        )}&select=id,title,module_context,updated_at,messages(count)&order=updated_at.desc&limit=30`
      );
      return rows.map((r) => {
        const msgCountArr = r.messages as { count?: number }[] | undefined;
        const count = Array.isArray(msgCountArr)
          ? Number(msgCountArr[0]?.count ?? 0)
          : 0;
        return {
          id: String(r.id),
          title: String(r.title),
          moduleContext: (r.module_context as ModuleId) || "assistant",
          updatedAt: toIsoString(r.updated_at),
          messageCount: count,
        };
      });
    }

    const db = await getSqliteDb();
    const rows = db
      .prepare(
        `SELECT c.id, c.title, c.module_context, c.updated_at,
                (SELECT COUNT(*) FROM messages m WHERE m.conversation_id = c.id) AS message_count
         FROM conversations c
         WHERE c.user_id = ?
         ORDER BY c.updated_at DESC
         LIMIT 30`
      )
      .all(userId) as Record<string, unknown>[];

    return rows.map((r) => ({
      id: String(r.id),
      title: String(r.title),
      moduleContext: (r.module_context as ModuleId) || "assistant",
      updatedAt: toIsoString(r.updated_at),
      messageCount: Number(r.message_count ?? 0),
    }));
  },

  async createConversation(
    userId: string,
    title: string,
    moduleContext: ModuleId = "assistant"
  ): Promise<string> {
    const id = crypto.randomUUID();
    const now = new Date().toISOString();

    if (isPostgresConfigured()) {
      await pgQuery(
        `INSERT INTO conversations (id, user_id, title, module_context, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [id, userId, title.slice(0, 80), moduleContext, now, now]
      );
      return id;
    }

    if (isSupabaseConfigured()) {
      await supabaseRequest("conversations", {
        method: "POST",
        body: {
          id,
          user_id: userId,
          title: title.slice(0, 80),
          module_context: moduleContext,
          created_at: now,
          updated_at: now,
        },
      });
      return id;
    }

    const db = await getSqliteDb();
    db.prepare(
      `INSERT INTO conversations (id, user_id, title, module_context, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).run(id, userId, title.slice(0, 80), moduleContext, now, now);
    return id;
  },

  async getConversationOwner(conversationId: string): Promise<string | null> {
    if (isPostgresConfigured()) {
      if (!isValidUuid(conversationId)) return null;
      const rows = await pgQuery<Record<string, unknown>>(
        "SELECT user_id FROM conversations WHERE id = $1 LIMIT 1",
        [conversationId]
      );
      return rows[0] ? String(rows[0].user_id) : null;
    }

    if (isSupabaseConfigured()) {
      if (!isValidUuid(conversationId)) return null;
      const rows = await supabaseRequest<Record<string, unknown>[]>(
        `conversations?id=eq.${encodeURIComponent(conversationId)}&select=user_id&limit=1`
      );
      return rows[0] ? String(rows[0].user_id) : null;
    }

    const db = await getSqliteDb();
    const row = db
      .prepare("SELECT user_id FROM conversations WHERE id = ?")
      .get(conversationId) as Record<string, unknown> | undefined;
    return row ? String(row.user_id) : null;
  },

  async getMessages(conversationId: string): Promise<ChatMessage[]> {
    if (isPostgresConfigured()) {
      if (!isValidUuid(conversationId)) return [];
      const rows = await pgQuery<Record<string, unknown>>(
        "SELECT * FROM messages WHERE conversation_id = $1 ORDER BY created_at ASC",
        [conversationId]
      );
      return rows.map(mapMessageRow);
    }

    if (isSupabaseConfigured()) {
      if (!isValidUuid(conversationId)) return [];
      const rows = await supabaseRequest<Record<string, unknown>[]>(
        `messages?conversation_id=eq.${encodeURIComponent(
          conversationId
        )}&order=created_at.asc`
      );
      return rows.map(mapMessageRow);
    }

    const db = await getSqliteDb();
    const rows = db
      .prepare("SELECT * FROM messages WHERE conversation_id = ? ORDER BY created_at ASC")
      .all(conversationId) as Record<string, unknown>[];

    return rows.map(mapMessageRow);
  },

  async addMessage(
    msg: Omit<ChatMessage, "id" | "createdAt">
  ): Promise<ChatMessage> {
    const id = crypto.randomUUID();
    const now = new Date().toISOString();

    if (isPostgresConfigured()) {
      await pgQuery(
        `INSERT INTO messages (
          id, conversation_id, role, content, detected_language, confidence,
          module_context, pending_action_json, action_confirmed, source_label,
          is_unclear_speech, created_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9, $10, $11, $12)`,
        [
          id,
          msg.conversationId,
          msg.role,
          msg.content,
          msg.detectedLanguage ?? null,
          msg.confidence ?? null,
          msg.moduleContext ?? null,
          msg.pendingAction ? JSON.stringify(msg.pendingAction) : null,
          Boolean(msg.actionConfirmed),
          msg.sourceLabel ?? null,
          Boolean(msg.isUnclearSpeech),
          now,
        ]
      );
      await pgQuery("UPDATE conversations SET updated_at = $1 WHERE id = $2", [
        now,
        msg.conversationId,
      ]);
      return { ...msg, id, createdAt: now };
    }

    if (isSupabaseConfigured()) {
      await supabaseRequest("messages", {
        method: "POST",
        body: {
          id,
          conversation_id: msg.conversationId,
          role: msg.role,
          content: msg.content,
          detected_language: msg.detectedLanguage ?? null,
          confidence: msg.confidence ?? null,
          module_context: msg.moduleContext ?? null,
          pending_action_json: msg.pendingAction ?? null,
          action_confirmed: Boolean(msg.actionConfirmed),
          source_label: msg.sourceLabel ?? null,
          is_unclear_speech: Boolean(msg.isUnclearSpeech),
          created_at: now,
        },
      });
      await supabaseRequest(
        `conversations?id=eq.${encodeURIComponent(msg.conversationId)}`,
        {
          method: "PATCH",
          body: { updated_at: now },
        }
      );
      return { ...msg, id, createdAt: now };
    }

    const db = await getSqliteDb();
    db.prepare(
      `INSERT INTO messages (
        id, conversation_id, role, content, detected_language, confidence,
        module_context, pending_action_json, action_confirmed, source_label,
        is_unclear_speech, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      msg.conversationId,
      msg.role,
      msg.content,
      msg.detectedLanguage ?? null,
      msg.confidence ?? null,
      msg.moduleContext ?? null,
      msg.pendingAction ? JSON.stringify(msg.pendingAction) : null,
      msg.actionConfirmed ? 1 : 0,
      msg.sourceLabel ?? null,
      msg.isUnclearSpeech ? 1 : 0,
      now
    );

    db.prepare("UPDATE conversations SET updated_at = ? WHERE id = ?").run(
      now,
      msg.conversationId
    );

    return { ...msg, id, createdAt: now };
  },

  async markMessageActionConfirmed(
    userId: string,
    messageId: string
  ): Promise<void> {
    if (isPostgresConfigured()) {
      if (!isValidUuid(userId) || !isValidUuid(messageId)) return;
      await pgQuery(
        `UPDATE messages
         SET action_confirmed = true
         WHERE id = $1
           AND conversation_id IN (SELECT id FROM conversations WHERE user_id = $2)`,
        [messageId, userId]
      );
      return;
    }

    if (isSupabaseConfigured()) {
      if (!isValidUuid(userId) || !isValidUuid(messageId)) return;
      const msgRows = await supabaseRequest<Record<string, unknown>[]>(
        `messages?id=eq.${encodeURIComponent(messageId)}&select=conversation_id&limit=1`
      );
      const convId = msgRows[0]?.conversation_id
        ? String(msgRows[0].conversation_id)
        : null;
      if (!convId) return;
      const owner = await this.getConversationOwner(convId);
      if (owner !== userId) return;

      await supabaseRequest(`messages?id=eq.${encodeURIComponent(messageId)}`, {
        method: "PATCH",
        body: { action_confirmed: true },
      });
      return;
    }

    const db = await getSqliteDb();
    db.prepare(
      `UPDATE messages
       SET action_confirmed = 1
       WHERE id = ?
         AND conversation_id IN (SELECT id FROM conversations WHERE user_id = ?)`
    ).run(messageId, userId);
  },

  async clearConversations(userId: string): Promise<void> {
    if (isPostgresConfigured()) {
      if (!isValidUuid(userId)) return;
      await pgQuery("DELETE FROM conversations WHERE user_id = $1", [userId]);
      return;
    }

    if (isSupabaseConfigured()) {
      if (!isValidUuid(userId)) return;
      await supabaseRequest(
        `conversations?user_id=eq.${encodeURIComponent(userId)}`,
        { method: "DELETE" }
      );
      return;
    }

    const db = await getSqliteDb();
    db.prepare("DELETE FROM conversations WHERE user_id = ?").run(userId);
  },

  async deleteConversation(
    userId: string,
    conversationId: string
  ): Promise<void> {
    if (isPostgresConfigured()) {
      if (!isValidUuid(userId) || !isValidUuid(conversationId)) return;
      await pgQuery(
        "DELETE FROM conversations WHERE id = $1 AND user_id = $2",
        [conversationId, userId]
      );
      return;
    }

    if (isSupabaseConfigured()) {
      if (!isValidUuid(userId) || !isValidUuid(conversationId)) return;
      await supabaseRequest(
        `conversations?id=eq.${encodeURIComponent(
          conversationId
        )}&user_id=eq.${encodeURIComponent(userId)}`,
        { method: "DELETE" }
      );
      return;
    }

    const db = await getSqliteDb();
    db.prepare("DELETE FROM conversations WHERE id = ? AND user_id = ?").run(
      conversationId,
      userId
    );
  },

  async listTransactions(userId: string): Promise<BusinessTransaction[]> {
    if (isPostgresConfigured()) {
      if (!isValidUuid(userId)) return [];
      const rows = await pgQuery<Record<string, unknown>>(
        "SELECT * FROM transactions WHERE user_id = $1 ORDER BY created_at DESC LIMIT 200",
        [userId]
      );
      return rows.map(mapTransactionRow);
    }

    if (isSupabaseConfigured()) {
      if (!isValidUuid(userId)) return [];
      const rows = await supabaseRequest<Record<string, unknown>[]>(
        `transactions?user_id=eq.${encodeURIComponent(
          userId
        )}&order=created_at.desc&limit=200`
      );
      return rows.map(mapTransactionRow);
    }

    const db = await getSqliteDb();
    const rows = db
      .prepare(
        "SELECT * FROM transactions WHERE user_id = ? ORDER BY created_at DESC LIMIT 200"
      )
      .all(userId) as Record<string, unknown>[];

    return rows.map(mapTransactionRow);
  },

  async createTransaction(
    userId: string,
    input: {
      type: "sale" | "expense" | "order";
      amount: number;
      item: string;
      customerName?: string | null;
      status?: "completed" | "pending" | "cancelled";
      notes?: string | null;
      confirmedByUser: boolean;
    }
  ): Promise<BusinessTransaction> {
    if (!input.confirmedByUser) {
      throw new Error(
        "Transactions can only be saved after explicit user confirmation."
      );
    }
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const status =
      input.status ?? (input.type === "order" ? "pending" : "completed");
    const item = input.item.trim();
    const customerName = input.customerName?.trim() || null;
    const notes = input.notes?.trim() || null;

    if (isPostgresConfigured()) {
      const rows = await pgQuery<Record<string, unknown>>(
        `INSERT INTO transactions (
          id, user_id, type, amount, item, customer_name, status, notes, confirmed_by_user, created_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, true, $9)
        RETURNING *`,
        [id, userId, input.type, input.amount, item, customerName, status, notes, now]
      );
      return rows[0]
        ? mapTransactionRow(rows[0])
        : {
            id,
            userId,
            type: input.type,
            amount: input.amount,
            item,
            customerName,
            status,
            notes,
            confirmedByUser: true,
            createdAt: now,
          };
    }

    if (isSupabaseConfigured()) {
      const rows = await supabaseRequest<Record<string, unknown>[]>(
        "transactions",
        {
          method: "POST",
          prefer: "return=representation",
          body: {
            id,
            user_id: userId,
            type: input.type,
            amount: input.amount,
            item,
            customer_name: customerName,
            status,
            notes,
            confirmed_by_user: true,
            created_at: now,
          },
        }
      );
      return rows[0]
        ? mapTransactionRow(rows[0])
        : {
            id,
            userId,
            type: input.type,
            amount: input.amount,
            item,
            customerName,
            status,
            notes,
            confirmedByUser: true,
            createdAt: now,
          };
    }

    const db = await getSqliteDb();
    db.prepare(
      `INSERT INTO transactions (
        id, user_id, type, amount, item, customer_name, status, notes, confirmed_by_user, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`
    ).run(id, userId, input.type, input.amount, item, customerName, status, notes, now);

    return {
      id,
      userId,
      type: input.type,
      amount: input.amount,
      item,
      customerName,
      status,
      notes,
      confirmedByUser: true,
      createdAt: now,
    };
  },

  async updateTransactionStatus(
    userId: string,
    id: string,
    status: "completed" | "pending" | "cancelled"
  ): Promise<void> {
    if (isPostgresConfigured()) {
      if (!isValidUuid(userId) || !isValidUuid(id)) return;
      await pgQuery(
        "UPDATE transactions SET status = $1 WHERE id = $2 AND user_id = $3",
        [status, id, userId]
      );
      return;
    }

    if (isSupabaseConfigured()) {
      if (!isValidUuid(userId) || !isValidUuid(id)) return;
      await supabaseRequest(
        `transactions?id=eq.${encodeURIComponent(id)}&user_id=eq.${encodeURIComponent(
          userId
        )}`,
        {
          method: "PATCH",
          body: { status },
        }
      );
      return;
    }

    const db = await getSqliteDb();
    db.prepare(
      "UPDATE transactions SET status = ? WHERE id = ? AND user_id = ?"
    ).run(status, id, userId);
  },

  async deleteTransaction(userId: string, id: string): Promise<void> {
    if (isPostgresConfigured()) {
      if (!isValidUuid(userId) || !isValidUuid(id)) return;
      await pgQuery("DELETE FROM transactions WHERE id = $1 AND user_id = $2", [
        id,
        userId,
      ]);
      return;
    }

    if (isSupabaseConfigured()) {
      if (!isValidUuid(userId) || !isValidUuid(id)) return;
      await supabaseRequest(
        `transactions?id=eq.${encodeURIComponent(id)}&user_id=eq.${encodeURIComponent(
          userId
        )}`,
        { method: "DELETE" }
      );
      return;
    }

    const db = await getSqliteDb();
    db.prepare("DELETE FROM transactions WHERE id = ? AND user_id = ?").run(
      id,
      userId
    );
  },

  async listReminders(userId: string): Promise<ReminderItem[]> {
    if (isPostgresConfigured()) {
      if (!isValidUuid(userId)) return [];
      const rows = await pgQuery<Record<string, unknown>>(
        "SELECT * FROM reminders WHERE user_id = $1 ORDER BY completed ASC, created_at DESC",
        [userId]
      );
      return rows.map(mapReminderRow);
    }

    if (isSupabaseConfigured()) {
      if (!isValidUuid(userId)) return [];
      const rows = await supabaseRequest<Record<string, unknown>[]>(
        `reminders?user_id=eq.${encodeURIComponent(
          userId
        )}&order=completed.asc,created_at.desc`
      );
      return rows.map(mapReminderRow);
    }

    const db = await getSqliteDb();
    const rows = db
      .prepare(
        "SELECT * FROM reminders WHERE user_id = ? ORDER BY completed ASC, created_at DESC"
      )
      .all(userId) as Record<string, unknown>[];

    return rows.map(mapReminderRow);
  },

  async createReminder(
    userId: string,
    input: { title: string; kind?: "reminder" | "task"; dueAt?: string | null }
  ): Promise<ReminderItem> {
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const title = input.title.trim();
    const kind = input.kind ?? "reminder";
    const dueAt = input.dueAt ?? null;

    if (isPostgresConfigured()) {
      const rows = await pgQuery<Record<string, unknown>>(
        `INSERT INTO reminders (id, user_id, title, kind, due_at, completed, created_at)
         VALUES ($1, $2, $3, $4, $5, false, $6)
         RETURNING *`,
        [id, userId, title, kind, dueAt, now]
      );
      return rows[0]
        ? mapReminderRow(rows[0])
        : {
            id,
            userId,
            title,
            kind,
            dueAt,
            completed: false,
            createdAt: now,
          };
    }

    if (isSupabaseConfigured()) {
      const rows = await supabaseRequest<Record<string, unknown>[]>("reminders", {
        method: "POST",
        prefer: "return=representation",
        body: {
          id,
          user_id: userId,
          title,
          kind,
          due_at: dueAt,
          completed: false,
          created_at: now,
        },
      });
      return rows[0]
        ? mapReminderRow(rows[0])
        : {
            id,
            userId,
            title,
            kind,
            dueAt,
            completed: false,
            createdAt: now,
          };
    }

    const db = await getSqliteDb();
    db.prepare(
      `INSERT INTO reminders (id, user_id, title, kind, due_at, completed, created_at)
       VALUES (?, ?, ?, ?, ?, 0, ?)`
    ).run(id, userId, title, kind, dueAt, now);

    return {
      id,
      userId,
      title,
      kind,
      dueAt,
      completed: false,
      createdAt: now,
    };
  },

  async toggleReminder(
    userId: string,
    id: string,
    completed: boolean
  ): Promise<void> {
    if (isPostgresConfigured()) {
      if (!isValidUuid(userId) || !isValidUuid(id)) return;
      await pgQuery(
        "UPDATE reminders SET completed = $1 WHERE id = $2 AND user_id = $3",
        [completed, id, userId]
      );
      return;
    }

    if (isSupabaseConfigured()) {
      if (!isValidUuid(userId) || !isValidUuid(id)) return;
      await supabaseRequest(
        `reminders?id=eq.${encodeURIComponent(id)}&user_id=eq.${encodeURIComponent(
          userId
        )}`,
        {
          method: "PATCH",
          body: { completed },
        }
      );
      return;
    }

    const db = await getSqliteDb();
    db.prepare(
      "UPDATE reminders SET completed = ? WHERE id = ? AND user_id = ?"
    ).run(completed ? 1 : 0, id, userId);
  },

  async deleteReminder(userId: string, id: string): Promise<void> {
    if (isPostgresConfigured()) {
      if (!isValidUuid(userId) || !isValidUuid(id)) return;
      await pgQuery("DELETE FROM reminders WHERE id = $1 AND user_id = $2", [
        id,
        userId,
      ]);
      return;
    }

    if (isSupabaseConfigured()) {
      if (!isValidUuid(userId) || !isValidUuid(id)) return;
      await supabaseRequest(
        `reminders?id=eq.${encodeURIComponent(id)}&user_id=eq.${encodeURIComponent(
          userId
        )}`,
        { method: "DELETE" }
      );
      return;
    }

    const db = await getSqliteDb();
    db.prepare("DELETE FROM reminders WHERE id = ? AND user_id = ?").run(
      id,
      userId
    );
  },
};
