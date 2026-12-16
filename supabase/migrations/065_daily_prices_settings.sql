-- ============================================================
-- 065_daily_prices_settings.sql
--
-- Configuration and run history for Settings -> Daily Prices
-- (Admin & Owner only).
-- Idempotent — safe to re-run in the Supabase SQL Editor.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.daily_prices_config (
  account_id UUID PRIMARY KEY REFERENCES public.accounts(id) ON DELETE CASCADE,
  gmail_email TEXT,
  gmail_refresh_token TEXT,
  gmail_connected_at TIMESTAMPTZ,
  subject_keyword TEXT NOT NULL DEFAULT 'Daily Prices',
  sender_filter TEXT,
  schedule_enabled BOOLEAN NOT NULL DEFAULT false,
  schedule_days INTEGER[] NOT NULL DEFAULT '{1,2,3,4,5}',
  schedule_time TEXT NOT NULL DEFAULT '10:05',
  cutoff_time TEXT NOT NULL DEFAULT '11:00',
  retry_interval_minutes INTEGER NOT NULL DEFAULT 10,
  entity_ids UUID[] NOT NULL DEFAULT '{}',
  tag_ids UUID[] NOT NULL DEFAULT '{}',
  contact_ids UUID[] NOT NULL DEFAULT '{}',
  opt_in_tag_id UUID REFERENCES public.tags(id) ON DELETE SET NULL,
  closed_window_mode TEXT NOT NULL DEFAULT 'skip',
  template_id UUID REFERENCES public.message_templates(id) ON DELETE SET NULL,
  paused BOOLEAN NOT NULL DEFAULT false,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.daily_prices_config TO authenticated;
GRANT ALL ON TABLE public.daily_prices_config TO service_role;

ALTER TABLE public.daily_prices_config ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS daily_prices_config_select ON public.daily_prices_config;
CREATE POLICY daily_prices_config_select ON public.daily_prices_config
  FOR SELECT USING (is_account_member(account_id, 'admin'));

DROP POLICY IF EXISTS daily_prices_config_insert ON public.daily_prices_config;
CREATE POLICY daily_prices_config_insert ON public.daily_prices_config
  FOR INSERT WITH CHECK (is_account_member(account_id, 'admin'));

DROP POLICY IF EXISTS daily_prices_config_update ON public.daily_prices_config;
CREATE POLICY daily_prices_config_update ON public.daily_prices_config
  FOR UPDATE USING (is_account_member(account_id, 'admin'));

DROP POLICY IF EXISTS daily_prices_config_delete ON public.daily_prices_config;
CREATE POLICY daily_prices_config_delete ON public.daily_prices_config
  FOR DELETE USING (is_account_member(account_id, 'admin'));

-- Run history table
CREATE TABLE IF NOT EXISTS public.daily_prices_runs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  run_date DATE NOT NULL DEFAULT CURRENT_DATE,
  price_date DATE,
  prices_count INTEGER NOT NULL DEFAULT 0,
  sent_count INTEGER NOT NULL DEFAULT 0,
  skipped_count INTEGER NOT NULL DEFAULT 0,
  failed_count INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'success',
  failed_contact_ids UUID[] NOT NULL DEFAULT '{}',
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_daily_prices_runs_account_created
  ON public.daily_prices_runs(account_id, created_at DESC);

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.daily_prices_runs TO authenticated;
GRANT ALL ON TABLE public.daily_prices_runs TO service_role;

ALTER TABLE public.daily_prices_runs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS daily_prices_runs_select ON public.daily_prices_runs;
CREATE POLICY daily_prices_runs_select ON public.daily_prices_runs
  FOR SELECT USING (is_account_member(account_id, 'admin'));

DROP POLICY IF EXISTS daily_prices_runs_insert ON public.daily_prices_runs;
CREATE POLICY daily_prices_runs_insert ON public.daily_prices_runs
  FOR INSERT WITH CHECK (is_account_member(account_id, 'admin'));

DROP POLICY IF EXISTS daily_prices_runs_update ON public.daily_prices_runs;
CREATE POLICY daily_prices_runs_update ON public.daily_prices_runs
  FOR UPDATE USING (is_account_member(account_id, 'admin'));
