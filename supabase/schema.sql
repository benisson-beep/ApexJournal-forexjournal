-- =========================================================================
-- ApexJournal Supabase Schema Migration: Multi-User Authentication & RLS
-- =========================================================================
-- Run this in your Supabase Dashboard SQL Editor:
-- https://supabase.com/dashboard/project/_/sql
--
-- This script:
-- 1. Adds user_id foreign key references to auth.users for accounts and trades.
-- 2. Enables Row Level Security (RLS) on accounts and trades.
-- 3. Creates strict security policies ensuring every user can only view,
--    insert, update, and delete their own trading accounts and trades.
-- 4. Automatically assigns any existing legacy un-scoped rows to your first/admin user.
-- =========================================================================

-- 1. Add user_id column to accounts
ALTER TABLE public.accounts 
  ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE;

-- Create index on accounts.user_id for fast user querying
CREATE INDEX IF NOT EXISTS idx_accounts_user_id ON public.accounts(user_id);

-- 2. Add user_id column to trades
ALTER TABLE public.trades 
  ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE;

-- Create index on trades.user_id for fast user querying
CREATE INDEX IF NOT EXISTS idx_trades_user_id ON public.trades(user_id);

-- 3. Enable Row-Level Security
ALTER TABLE public.accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trades ENABLE ROW LEVEL SECURITY;

-- 4. Accounts Table RLS Policies
DROP POLICY IF EXISTS "Users can only view their own accounts" ON public.accounts;
CREATE POLICY "Users can only view their own accounts"
  ON public.accounts FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert their own accounts" ON public.accounts;
CREATE POLICY "Users can insert their own accounts"
  ON public.accounts FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update their own accounts" ON public.accounts;
CREATE POLICY "Users can update their own accounts"
  ON public.accounts FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete their own accounts" ON public.accounts;
CREATE POLICY "Users can delete their own accounts"
  ON public.accounts FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id);

-- 5. Trades Table RLS Policies
DROP POLICY IF EXISTS "Users can only view their own trades" ON public.trades;
CREATE POLICY "Users can only view their own trades"
  ON public.trades FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert their own trades" ON public.trades;
CREATE POLICY "Users can insert their own trades"
  ON public.trades FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update their own trades" ON public.trades;
CREATE POLICY "Users can update their own trades"
  ON public.trades FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete their own trades" ON public.trades;
CREATE POLICY "Users can delete their own trades"
  ON public.trades FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id);

-- 6. Assign any existing legacy rows to your primary user
-- This ensures existing trades/accounts don't get lost or orphaned,
-- while completely hiding them from any other newly registered users.
DO $$
DECLARE
  primary_user_id UUID;
BEGIN
  SELECT id INTO primary_user_id FROM auth.users ORDER BY created_at ASC LIMIT 1;
  
  IF primary_user_id IS NOT NULL THEN
    UPDATE public.accounts SET user_id = primary_user_id WHERE user_id IS NULL;
    UPDATE public.trades SET user_id = primary_user_id WHERE user_id IS NULL;
  END IF;
END $$;
-- =========================================================================
-- SPRINT 1 MIGRATION: MetaTrader (MT4/MT5) Auto-Sync
-- Append-only block. Safe to re-run (idempotent).
-- =========================================================================

-- 0. Extension needed for gen_random_bytes (already enabled on Supabase,
--    this is a safe no-op if so)
CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

-- 1. Ensure created_at exists on accounts and trades
ALTER TABLE public.accounts
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT now();

ALTER TABLE public.trades
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT now();

-- 2. Per-account sync API key (existing rows get a unique key automatically,
--    because the default is volatile and evaluated per row)
ALTER TABLE public.accounts
  ADD COLUMN IF NOT EXISTS sync_api_key TEXT UNIQUE
  DEFAULT ('aj_live_' || encode(extensions.gen_random_bytes(16), 'hex'));

CREATE INDEX IF NOT EXISTS idx_accounts_sync_api_key
  ON public.accounts(sync_api_key);

-- 3. Prepare tickets for the unique constraint:
--    manual trades are saved with ticket = '' (see toDbTrade), which would
--    collide on (account_id, ticket). Convert them to NULL, because Postgres
--    allows many NULLs in a UNIQUE constraint.
ALTER TABLE public.trades ALTER COLUMN ticket DROP NOT NULL;
UPDATE public.trades SET ticket = NULL WHERE ticket = '';

-- 4. UNIQUE (account_id, ticket) so EA retries upsert cleanly
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'trades_account_id_ticket_key'
      AND conrelid = 'public.trades'::regclass
  ) THEN
    ALTER TABLE public.trades
      ADD CONSTRAINT trades_account_id_ticket_key UNIQUE (account_id, ticket);
  END IF;
END $$;

-- 5. Ingestion RPC called by the Next.js webhook
CREATE OR REPLACE FUNCTION public.ingest_mt_trade(p_api_key TEXT, p_trade JSONB)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_account public.accounts%ROWTYPE;
  v_trade   public.trades%ROWTYPE;
  v_ticket  TEXT;
BEGIN
  IF p_api_key IS NULL OR btrim(p_api_key) = '' THEN
    RAISE EXCEPTION 'INVALID_API_KEY';
  END IF;

  -- Lock the account row so concurrent ingests for the same account
  -- are serialized and the balance recalculation is always consistent.
  SELECT * INTO v_account
  FROM public.accounts
  WHERE sync_api_key = p_api_key
    AND sync_enabled = true
  LIMIT 1
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'INVALID_API_KEY';
  END IF;

  v_ticket := NULLIF(btrim(p_trade->>'ticket'), '');
  IF v_ticket IS NULL THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: ticket is required';
  END IF;

  INSERT INTO public.trades (
    id, ticket, account_id, user_id, symbol, direction, lot_size,
    open_price, close_price, stop_loss, take_profit, pips,
    gross_pnl, commission, swap, net_pnl, r_multiple, status,
    open_time, close_time, session, tags, notes
  )
  VALUES (
    'tr-mt-' || v_account.id::text || '-' || v_ticket,
    v_ticket,
    v_account.id,
    v_account.user_id,
    p_trade->>'symbol',
    p_trade->>'direction',
    (p_trade->>'lot_size')::numeric,
    (p_trade->>'open_price')::numeric,
    (p_trade->>'close_price')::numeric,
    NULLIF(p_trade->>'stop_loss', '')::numeric,
    NULLIF(p_trade->>'take_profit', '')::numeric,
    COALESCE((p_trade->>'pips')::numeric, 0),
    COALESCE((p_trade->>'gross_pnl')::numeric, 0),
    COALESCE((p_trade->>'commission')::numeric, 0),
    COALESCE((p_trade->>'swap')::numeric, 0),
    COALESCE((p_trade->>'net_pnl')::numeric, 0),
    NULLIF(p_trade->>'r_multiple', '')::numeric,
    COALESCE(p_trade->>'status', 'BE'),
    (p_trade->>'open_time')::timestamptz,
    (p_trade->>'close_time')::timestamptz,
    COALESCE(p_trade->>'session', 'New York'),
    COALESCE(p_trade->'tags', '[]'::jsonb),
    p_trade->>'notes'
  )
  ON CONFLICT (account_id, ticket) DO UPDATE SET
    symbol      = EXCLUDED.symbol,
    direction   = EXCLUDED.direction,
    lot_size    = EXCLUDED.lot_size,
    open_price  = EXCLUDED.open_price,
    close_price = EXCLUDED.close_price,
    stop_loss   = EXCLUDED.stop_loss,
    take_profit = EXCLUDED.take_profit,
    pips        = EXCLUDED.pips,
    gross_pnl   = EXCLUDED.gross_pnl,
    commission  = EXCLUDED.commission,
    swap        = EXCLUDED.swap,
    net_pnl     = EXCLUDED.net_pnl,
    r_multiple  = EXCLUDED.r_multiple,
    status      = EXCLUDED.status,
    open_time   = EXCLUDED.open_time,
    close_time  = EXCLUDED.close_time,
    session     = EXCLUDED.session
    -- tags, notes and chart_url are intentionally NOT overwritten, so a
    -- retry never erases what the user wrote in the journal.
  RETURNING * INTO v_trade;

  -- Atomic balance recalculation
  UPDATE public.accounts
  SET current_balance = initial_balance
    + COALESCE((SELECT SUM(net_pnl) FROM public.trades WHERE account_id = v_account.id), 0)
  WHERE id = v_account.id;

  RETURN to_jsonb(v_trade);
END;
$$;

-- 6. Permissions
REVOKE ALL ON FUNCTION public.ingest_mt_trade(TEXT, JSONB) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ingest_mt_trade(TEXT, JSONB) TO anon, authenticated;

-- =========================================================================
-- MetaApi Cloud Synchronization: account synchronization metadata
-- Append-only block. Safe to re-run (idempotent).
-- =========================================================================

ALTER TABLE public.accounts
  ADD COLUMN IF NOT EXISTS sync_provider TEXT DEFAULT 'manual',
  ADD COLUMN IF NOT EXISTS metaapi_account_id TEXT,
  ADD COLUMN IF NOT EXISTS metaapi_region TEXT,
  ADD COLUMN IF NOT EXISTS metaapi_state TEXT DEFAULT 'UNDEPLOYED',
  ADD COLUMN IF NOT EXISTS last_synced_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS sync_error TEXT;

CREATE INDEX IF NOT EXISTS idx_accounts_metaapi_account_id
  ON public.accounts(metaapi_account_id)
  WHERE metaapi_account_id IS NOT NULL;

NOTIFY pgrst, 'reload schema';

-- =========================================================================
-- SPRINT 2 MIGRATION: Per-Account Sync API Key Rotation & Account Guardrails
-- Append-only block. Safe to re-run (idempotent).
-- =========================================================================

-- 1. RPC to rotate an account's sync_api_key (owner-verified via auth.uid())
--    Uses TEXT for p_account_id to match app-generated 'acc-...' IDs (and casts
--    id::text so it works regardless of whether accounts.id is TEXT or UUID).
CREATE OR REPLACE FUNCTION public.rotate_account_sync_key(p_account_id TEXT)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_new_key TEXT;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED';
  END IF;

  IF p_account_id IS NULL OR btrim(p_account_id) = '' THEN
    RAISE EXCEPTION 'INVALID_ACCOUNT_ID';
  END IF;

  v_new_key := 'aj_live_' || encode(extensions.gen_random_bytes(16), 'hex');

  UPDATE public.accounts
  SET sync_api_key = v_new_key
  WHERE id::text = btrim(p_account_id)
    AND user_id = auth.uid();

  IF NOT FOUND THEN
    RAISE EXCEPTION 'ACCOUNT_NOT_FOUND_OR_UNAUTHORIZED';
  END IF;

  RETURN v_new_key;
END;
$$;

REVOKE ALL ON FUNCTION public.rotate_account_sync_key(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rotate_account_sync_key(TEXT) TO authenticated;

-- 2. Update ingest_mt_trade to enforce account_id match when provided
CREATE OR REPLACE FUNCTION public.ingest_mt_trade(p_api_key TEXT, p_trade JSONB)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_account            public.accounts%ROWTYPE;
  v_trade              public.trades%ROWTYPE;
  v_ticket             TEXT;
  v_payload_account_id TEXT;
BEGIN
  IF p_api_key IS NULL OR btrim(p_api_key) = '' THEN
    RAISE EXCEPTION 'INVALID_API_KEY';
  END IF;

  -- Lock the account row so concurrent ingests for the same account
  -- are serialized and the balance recalculation is always consistent.
  SELECT * INTO v_account
  FROM public.accounts
  WHERE sync_api_key = p_api_key
    AND sync_enabled = true
  LIMIT 1
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'INVALID_API_KEY';
  END IF;

  v_payload_account_id := NULLIF(btrim(p_trade->>'account_id'), '');
  IF v_payload_account_id IS NOT NULL AND v_payload_account_id <> v_account.id::text THEN
    RAISE EXCEPTION 'ACCOUNT_ID_MISMATCH';
  END IF;

  v_ticket := NULLIF(btrim(p_trade->>'ticket'), '');
  IF v_ticket IS NULL THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: ticket is required';
  END IF;

  INSERT INTO public.trades (
    id, ticket, account_id, user_id, symbol, direction, lot_size,
    open_price, close_price, stop_loss, take_profit, pips,
    gross_pnl, commission, swap, net_pnl, r_multiple, status,
    open_time, close_time, session, tags, notes
  )
  VALUES (
    'tr-mt-' || v_account.id::text || '-' || v_ticket,
    v_ticket,
    v_account.id,
    v_account.user_id,
    p_trade->>'symbol',
    p_trade->>'direction',
    (p_trade->>'lot_size')::numeric,
    (p_trade->>'open_price')::numeric,
    (p_trade->>'close_price')::numeric,
    NULLIF(p_trade->>'stop_loss', '')::numeric,
    NULLIF(p_trade->>'take_profit', '')::numeric,
    COALESCE((p_trade->>'pips')::numeric, 0),
    COALESCE((p_trade->>'gross_pnl')::numeric, 0),
    COALESCE((p_trade->>'commission')::numeric, 0),
    COALESCE((p_trade->>'swap')::numeric, 0),
    COALESCE((p_trade->>'net_pnl')::numeric, 0),
    NULLIF(p_trade->>'r_multiple', '')::numeric,
    COALESCE(p_trade->>'status', 'BE'),
    (p_trade->>'open_time')::timestamptz,
    (p_trade->>'close_time')::timestamptz,
    COALESCE(p_trade->>'session', 'New York'),
    COALESCE(p_trade->'tags', '[]'::jsonb),
    p_trade->>'notes'
  )
  ON CONFLICT (account_id, ticket) DO UPDATE SET
    symbol      = EXCLUDED.symbol,
    direction   = EXCLUDED.direction,
    lot_size    = EXCLUDED.lot_size,
    open_price  = EXCLUDED.open_price,
    close_price = EXCLUDED.close_price,
    stop_loss   = EXCLUDED.stop_loss,
    take_profit = EXCLUDED.take_profit,
    pips        = EXCLUDED.pips,
    gross_pnl   = EXCLUDED.gross_pnl,
    commission  = EXCLUDED.commission,
    swap        = EXCLUDED.swap,
    net_pnl     = EXCLUDED.net_pnl,
    r_multiple  = EXCLUDED.r_multiple,
    status      = EXCLUDED.status,
    open_time   = EXCLUDED.open_time,
    close_time  = EXCLUDED.close_time,
    session     = EXCLUDED.session
    -- tags, notes and chart_url are intentionally NOT overwritten, so a
    -- retry never erases what the user wrote in the journal.
  RETURNING * INTO v_trade;

  -- Atomic balance recalculation
  UPDATE public.accounts
  SET current_balance = initial_balance
    + COALESCE((SELECT SUM(net_pnl) FROM public.trades WHERE account_id = v_account.id), 0)
  WHERE id = v_account.id;

  RETURN to_jsonb(v_trade);
END;
$$;

REVOKE ALL ON FUNCTION public.ingest_mt_trade(TEXT, JSONB) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ingest_mt_trade(TEXT, JSONB) TO anon, authenticated;