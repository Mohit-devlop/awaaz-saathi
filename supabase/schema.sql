-- Optional Supabase PostgreSQL Schema for Awaaz Saathi
-- Run this in your Supabase SQL Editor if migrating from built-in SQLite to Supabase.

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
