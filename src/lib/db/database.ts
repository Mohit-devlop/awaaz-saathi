import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import crypto from "node:crypto";
import {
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

let dbInstance: DatabaseSync | null = null;

export function isSupabaseConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() &&
      process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()
  );
}

export function getDatabaseProviderName(): "sqlite" | "supabase" {
  return isSupabaseConfigured() ? "supabase" : "sqlite";
}

function getDb(): DatabaseSync {
  if (dbInstance) return dbInstance;

  const dataDir = path.join(process.cwd(), "data");
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }

  const dbPath = path.join(dataDir, "awaaz-saathi.db");
  const db = new DatabaseSync(dbPath);
  db.exec("PRAGMA journal_mode = WAL;");
  db.exec("PRAGMA foreign_keys = ON;");

  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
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

  dbInstance = db;
  return db;
}

function mapUserRow(row: Record<string, unknown>): UserProfile {
  return {
    id: String(row.id),
    name: String(row.name),
    email: row.email ? String(row.email) : null,
    phone: row.phone ? String(row.phone) : null,
    isGuest: Boolean(row.is_guest),
    category: (row.category as UserCategory) || "citizen",
    preferredLanguage: (row.preferred_language as LanguageCode) || "auto",
    location: String(row.location || "Ahmedabad"),
    largeText: Boolean(row.large_text),
    autoSpeak: Boolean(row.auto_speak),
    continuousListening: Boolean(row.continuous_listening),
    noiseEnvironment: (row.noise_environment as NoiseEnvironment) || "quiet",
    createdAt: String(row.created_at),
  };
}

export const dbRepo = {
  createUser(input: {
    name: string;
    email?: string | null;
    phone?: string | null;
    passwordHash?: string | null;
    isGuest?: boolean;
    category?: UserCategory;
    preferredLanguage?: LanguageCode;
    location?: string;
  }): UserProfile {
    const db = getDb();
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const category = input.category ?? "citizen";
    const largeText = category === "senior" ? 1 : 0;

    db.prepare(
      `INSERT INTO users (
        id, name, email, phone, password_hash, is_guest, category,
        preferred_language, location, large_text, auto_speak,
        continuous_listening, noise_environment, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 0, 'quiet', ?)`
    ).run(
      id,
      input.name.trim(),
      input.email ? input.email.trim().toLowerCase() : null,
      input.phone ? input.phone.trim() : null,
      input.passwordHash ?? null,
      input.isGuest ? 1 : 0,
      category,
      input.preferredLanguage ?? "auto",
      input.location?.trim() || "Ahmedabad",
      largeText,
      now
    );

    return this.getUserById(id)!;
  },

  getUserById(id: string): UserProfile | null {
    const db = getDb();
    const row = db.prepare("SELECT * FROM users WHERE id = ?").get(id) as
      | Record<string, unknown>
      | undefined;
    return row ? mapUserRow(row) : null;
  },

  getUserAuthByEmail(email: string): { user: UserProfile; passwordHash: string | null } | null {
    const db = getDb();
    const row = db
      .prepare("SELECT * FROM users WHERE email = ?")
      .get(email.trim().toLowerCase()) as Record<string, unknown> | undefined;
    if (!row) return null;
    return {
      user: mapUserRow(row),
      passwordHash: row.password_hash ? String(row.password_hash) : null,
    };
  },

  updateUserProfile(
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
  ): UserProfile | null {
    const existing = this.getUserById(userId);
    if (!existing) return null;

    const nextName =
      typeof updates.name === "string" && updates.name.trim()
        ? updates.name.trim()
        : existing.name;
    const nextLocation =
      typeof updates.location === "string" && updates.location.trim()
        ? updates.location.trim()
        : existing.location;

    const db = getDb();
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
      updates.category ?? existing.category,
      updates.preferredLanguage ?? existing.preferredLanguage,
      nextLocation,
      (updates.largeText ?? existing.largeText) ? 1 : 0,
      (updates.autoSpeak ?? existing.autoSpeak) ? 1 : 0,
      (updates.continuousListening ?? existing.continuousListening) ? 1 : 0,
      updates.noiseEnvironment ?? existing.noiseEnvironment,
      userId
    );

    return this.getUserById(userId);
  },

  listConversations(userId: string): ConversationSummary[] {
    const db = getDb();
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
      updatedAt: String(r.updated_at),
      messageCount: Number(r.message_count ?? 0),
    }));
  },

  createConversation(userId: string, title: string, moduleContext: ModuleId = "assistant"): string {
    const db = getDb();
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO conversations (id, user_id, title, module_context, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).run(id, userId, title.slice(0, 80), moduleContext, now, now);
    return id;
  },

  getConversationOwner(conversationId: string): string | null {
    const db = getDb();
    const row = db
      .prepare("SELECT user_id FROM conversations WHERE id = ?")
      .get(conversationId) as Record<string, unknown> | undefined;
    return row ? String(row.user_id) : null;
  },

  getMessages(conversationId: string): ChatMessage[] {
    const db = getDb();
    const rows = db
      .prepare("SELECT * FROM messages WHERE conversation_id = ? ORDER BY created_at ASC")
      .all(conversationId) as Record<string, unknown>[];

    return rows.map((r) => ({
      id: String(r.id),
      conversationId: String(r.conversation_id),
      role: r.role as ChatMessage["role"],
      content: String(r.content),
      detectedLanguage: r.detected_language ? String(r.detected_language) : undefined,
      confidence: typeof r.confidence === "number" ? r.confidence : undefined,
      moduleContext: (r.module_context as ModuleId) || undefined,
      pendingAction: r.pending_action_json
        ? (JSON.parse(String(r.pending_action_json)) as PendingAction)
        : null,
      actionConfirmed: Boolean(r.action_confirmed),
      sourceLabel: (r.source_label as ChatMessage["sourceLabel"]) || undefined,
      isUnclearSpeech: Boolean(r.is_unclear_speech),
      createdAt: String(r.created_at),
    }));
  },

  addMessage(msg: Omit<ChatMessage, "id" | "createdAt">): ChatMessage {
    const db = getDb();
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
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

  markMessageActionConfirmed(userId: string, messageId: string): void {
    const db = getDb();
    db.prepare(
      `UPDATE messages
       SET action_confirmed = 1
       WHERE id = ?
         AND conversation_id IN (SELECT id FROM conversations WHERE user_id = ?)`
    ).run(messageId, userId);
  },

  clearConversations(userId: string): void {
    const db = getDb();
    db.prepare("DELETE FROM conversations WHERE user_id = ?").run(userId);
  },

  deleteConversation(userId: string, conversationId: string): void {
    const db = getDb();
    db.prepare("DELETE FROM conversations WHERE id = ? AND user_id = ?").run(
      conversationId,
      userId
    );
  },

  listTransactions(userId: string): BusinessTransaction[] {
    const db = getDb();
    const rows = db
      .prepare("SELECT * FROM transactions WHERE user_id = ? ORDER BY created_at DESC LIMIT 200")
      .all(userId) as Record<string, unknown>[];

    return rows.map((r) => ({
      id: String(r.id),
      userId: String(r.user_id),
      type: r.type as BusinessTransaction["type"],
      amount: Number(r.amount),
      item: String(r.item),
      customerName: r.customer_name ? String(r.customer_name) : null,
      status: r.status as BusinessTransaction["status"],
      notes: r.notes ? String(r.notes) : null,
      confirmedByUser: Boolean(r.confirmed_by_user),
      createdAt: String(r.created_at),
    }));
  },

  createTransaction(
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
  ): BusinessTransaction {
    if (!input.confirmedByUser) {
      throw new Error("Transactions can only be saved after explicit user confirmation.");
    }
    const db = getDb();
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO transactions (
        id, user_id, type, amount, item, customer_name, status, notes, confirmed_by_user, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`
    ).run(
      id,
      userId,
      input.type,
      input.amount,
      input.item.trim(),
      input.customerName?.trim() || null,
      input.status ?? (input.type === "order" ? "pending" : "completed"),
      input.notes?.trim() || null,
      now
    );

    return {
      id,
      userId,
      type: input.type,
      amount: input.amount,
      item: input.item.trim(),
      customerName: input.customerName?.trim() || null,
      status: input.status ?? (input.type === "order" ? "pending" : "completed"),
      notes: input.notes?.trim() || null,
      confirmedByUser: true,
      createdAt: now,
    };
  },

  updateTransactionStatus(
    userId: string,
    id: string,
    status: "completed" | "pending" | "cancelled"
  ): void {
    const db = getDb();
    db.prepare("UPDATE transactions SET status = ? WHERE id = ? AND user_id = ?").run(
      status,
      id,
      userId
    );
  },

  deleteTransaction(userId: string, id: string): void {
    const db = getDb();
    db.prepare("DELETE FROM transactions WHERE id = ? AND user_id = ?").run(id, userId);
  },

  listReminders(userId: string): ReminderItem[] {
    const db = getDb();
    const rows = db
      .prepare("SELECT * FROM reminders WHERE user_id = ? ORDER BY completed ASC, created_at DESC")
      .all(userId) as Record<string, unknown>[];

    return rows.map((r) => ({
      id: String(r.id),
      userId: String(r.user_id),
      title: String(r.title),
      kind: (r.kind as "reminder" | "task") || "reminder",
      dueAt: r.due_at ? String(r.due_at) : null,
      completed: Boolean(r.completed),
      createdAt: String(r.created_at),
    }));
  },

  createReminder(
    userId: string,
    input: { title: string; kind?: "reminder" | "task"; dueAt?: string | null }
  ): ReminderItem {
    const db = getDb();
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO reminders (id, user_id, title, kind, due_at, completed, created_at)
       VALUES (?, ?, ?, ?, ?, 0, ?)`
    ).run(id, userId, input.title.trim(), input.kind ?? "reminder", input.dueAt ?? null, now);

    return {
      id,
      userId,
      title: input.title.trim(),
      kind: input.kind ?? "reminder",
      dueAt: input.dueAt ?? null,
      completed: false,
      createdAt: now,
    };
  },

  toggleReminder(userId: string, id: string, completed: boolean): void {
    const db = getDb();
    db.prepare("UPDATE reminders SET completed = ? WHERE id = ? AND user_id = ?").run(
      completed ? 1 : 0,
      id,
      userId
    );
  },

  deleteReminder(userId: string, id: string): void {
    const db = getDb();
    db.prepare("DELETE FROM reminders WHERE id = ? AND user_id = ?").run(id, userId);
  },
};
