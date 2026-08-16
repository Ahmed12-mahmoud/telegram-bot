-- مخطط قاعدة بيانات بوت تليجرام (PostgreSQL / Supabase)

CREATE TABLE IF NOT EXISTS public.mention_users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  telegram_user_id BIGINT UNIQUE,
  username TEXT,
  first_name TEXT,
  username_lower TEXT GENERATED ALWAYS AS (lower(username)) STORED,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS mention_users_username_lower_key
  ON public.mention_users (username_lower);

CREATE TABLE IF NOT EXISTS public.warnings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  chat_id BIGINT NOT NULL,
  telegram_user_id BIGINT NOT NULL,
  display_name TEXT,
  count INT NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (chat_id, telegram_user_id)
);

CREATE TABLE IF NOT EXISTS public.muted_users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  chat_id BIGINT NOT NULL,
  telegram_user_id BIGINT NOT NULL,
  display_name TEXT,
  muted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (chat_id, telegram_user_id)
);

CREATE TABLE IF NOT EXISTS public.banned_users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  chat_id BIGINT NOT NULL,
  telegram_user_id BIGINT NOT NULL,
  display_name TEXT,
  banned_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (chat_id, telegram_user_id)
);

CREATE TABLE IF NOT EXISTS public.bot_state (
  telegram_user_id BIGINT PRIMARY KEY,
  awaiting TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.active_calls (
  chat_id BIGINT PRIMARY KEY,
  started_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.custom_replies (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  chat_id BIGINT NOT NULL,
  trigger TEXT NOT NULL,
  trigger_lower TEXT NOT NULL,
  response TEXT,
  media_type TEXT,
  file_id TEXT,
  created_by BIGINT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (chat_id, trigger_lower)
);

CREATE TABLE IF NOT EXISTS public.scheduled_unpins (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  chat_id BIGINT NOT NULL,
  message_id BIGINT NOT NULL,
  unpin_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS scheduled_unpins_due_idx ON public.scheduled_unpins (unpin_at);

CREATE TABLE IF NOT EXISTS public.khatmat_counters (
  chat_id BIGINT PRIMARY KEY,
  count INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- على Supabase فقط: صلاحيات لدور الخدمة (يتخطى RLS)
-- GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
