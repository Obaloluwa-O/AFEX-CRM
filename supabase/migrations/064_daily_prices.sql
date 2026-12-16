-- ============================================================
-- 064_daily_prices.sql
--
-- Stores daily commodity prices ingested from the 10:00 AM
-- "Daily Prices" email JSON payload.
-- Idempotent — safe to re-run in the Supabase SQL Editor.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.daily_prices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  price_date DATE NOT NULL,
  commodity TEXT NOT NULL,
  price NUMERIC NOT NULL,
  received_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (account_id, price_date, commodity)
);

CREATE INDEX IF NOT EXISTS idx_daily_prices_account_date
  ON public.daily_prices(account_id, price_date DESC);

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.daily_prices TO authenticated;
GRANT ALL ON TABLE public.daily_prices TO service_role;

ALTER TABLE public.daily_prices ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS daily_prices_select ON public.daily_prices;
CREATE POLICY daily_prices_select ON public.daily_prices
  FOR SELECT USING (is_account_member(account_id));

DROP POLICY IF EXISTS daily_prices_insert ON public.daily_prices;
CREATE POLICY daily_prices_insert ON public.daily_prices
  FOR INSERT WITH CHECK (is_account_member(account_id, 'admin'));

DROP POLICY IF EXISTS daily_prices_update ON public.daily_prices;
CREATE POLICY daily_prices_update ON public.daily_prices
  FOR UPDATE USING (is_account_member(account_id, 'admin'));
