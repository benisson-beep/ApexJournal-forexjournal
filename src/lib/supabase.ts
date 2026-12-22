import { createClient } from '@supabase/supabase-js';
import {
  MetaApiDeployState,
  SyncProvider,
  Trade,
  TradeTag,
  TradingAccount,
} from '../types/trade';
import {
  getAccountStage,
  normalizeAccountStage,
  normalizeAccountStatus,
} from './account-utils';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
const supabaseKey =
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
  '';

export const supabase = createClient(supabaseUrl, supabaseKey);

type DbRow = Record<string, unknown>;

const isOneOf = <T extends string>(value: unknown, values: readonly T[]): value is T =>
  values.some((candidate) => candidate === value);

const enumFromDb = <T extends string>(value: unknown, values: readonly T[], fallback: T): T =>
  isOneOf(value, values) ? value : fallback;

const stringFromDb = (value: unknown, fallback = ''): string =>
  typeof value === 'string' ? value : fallback;

const isTradeTag = (value: unknown): value is TradeTag => {
  if (typeof value !== 'object' || value === null) return false;
  const tag = value as Record<string, unknown>;
  return (
    typeof tag.id === 'string' &&
    typeof tag.name === 'string' &&
    isOneOf(tag.type, ['SETUP', 'MISTAKE', 'CUSTOM'])
  );
};

// --- Serializers / Deserializers ---

export const toDbAccount = (account: TradingAccount, userId?: string) => {
  const data: DbRow = {
    id: account.id,
    name: account.name,
    broker: account.broker || '',
    account_number: account.accountNumber || '',
    server: account.server || '',
    currency: account.currency || 'USD',
    initial_balance: account.initialBalance ?? 0,
    current_balance: account.currentBalance ?? 0,
    is_live: Boolean(account.isLive),
    sync_enabled: Boolean(account.syncEnabled),
    sync_provider: account.syncProvider || 'manual',
    metaapi_account_id: account.metaapiAccountId ?? null,
    metaapi_region: account.metaapiRegion ?? null,
    metaapi_state: account.metaapiState || 'UNDEPLOYED',
    last_synced_at: account.lastSyncedAt ?? null,
    sync_error: account.syncError ?? null,
    account_type: account.accountType || 'PROP_CHALLENGE',
    phase: account.phase || 'Phase 1',
    firm: account.firm || account.broker || 'Other',
    stage: getAccountStage(account),
    account_size: account.accountSize ?? account.initialBalance ?? 0,
    status: normalizeAccountStatus(account.status).toUpperCase(),
  };
  if (account.syncApiKey) {
    data.sync_api_key = account.syncApiKey;
  }
  if (userId) {
    data.user_id = userId;
  }
  return data;
};

export const mapRowToAccount = (row: DbRow): TradingAccount => ({
  id: stringFromDb(row.id),
  name: stringFromDb(row.name, 'Trading Account'),
  broker: stringFromDb(row.broker),
  accountNumber: stringFromDb(row.account_number),
  server: stringFromDb(row.server),
  currency: stringFromDb(row.currency, 'USD'),
  initialBalance: Number(row.initial_balance) || 0,
  currentBalance: Number(row.current_balance) || 0,
  isLive: Boolean(row.is_live),
  syncEnabled: Boolean(row.sync_enabled),
  syncApiKey: stringFromDb(row.sync_api_key) || undefined,
  syncProvider: enumFromDb(
    row.sync_provider,
    ['manual', 'ea', 'metaapi'] as const,
    'manual'
  ) as SyncProvider,
  metaapiAccountId: stringFromDb(row.metaapi_account_id) || undefined,
  metaapiRegion: stringFromDb(row.metaapi_region) || undefined,
  metaapiState: enumFromDb(
    row.metaapi_state,
    ['UNDEPLOYED', 'DEPLOYING', 'DEPLOYED', 'SYNCING', 'ERROR'] as const,
    'UNDEPLOYED'
  ) as MetaApiDeployState,
  lastSyncedAt: stringFromDb(row.last_synced_at) || undefined,
  syncError: stringFromDb(row.sync_error) || undefined,
  accountType: enumFromDb(
    row.account_type,
    ['PROP_CHALLENGE', 'PROP_FUNDED', 'LIVE_BROKER', 'DEMO'] as const,
    'PROP_CHALLENGE'
  ),
  phase: stringFromDb(row.phase, 'Phase 1'),
  firm: stringFromDb(row.firm, stringFromDb(row.broker, 'Other')),
  stage: normalizeAccountStage(
    stringFromDb(row.stage),
    enumFromDb(row.account_type, ['PROP_CHALLENGE', 'PROP_FUNDED', 'LIVE_BROKER', 'DEMO'] as const, 'PROP_CHALLENGE'),
    stringFromDb(row.phase, 'Phase 1')
  ),
  accountSize: Number(row.account_size) || Number(row.initial_balance) || 0,
  status: normalizeAccountStatus(stringFromDb(row.status)),
});

export const fromDbAccount = mapRowToAccount;

export const isMetaApiEnabled = (): boolean =>
  process.env.NEXT_PUBLIC_METAAPI_ENABLED === 'true';

export const toDbTrade = (trade: Trade, userId?: string) => {
  const data: DbRow = {
    id: trade.id,
    ticket: trade.ticket || '',
    account_id: trade.accountId && trade.accountId.trim() !== '' ? trade.accountId : null,
    symbol: trade.symbol,
    direction: trade.direction,
    lot_size: trade.lotSize,
    open_price: trade.openPrice,
    close_price: trade.closePrice,
    stop_loss: trade.stopLoss ?? null,
    take_profit: trade.takeProfit ?? null,
    pips: trade.pips ?? 0,
    gross_pnl: trade.grossPnl ?? 0,
    commission: trade.commission ?? 0,
    swap: trade.swap ?? 0,
    net_pnl: trade.netPnl ?? 0,
    r_multiple: trade.rMultiple ?? null,
    status: trade.status,
    open_time: trade.openTime,
    close_time: trade.closeTime,
    session: trade.session || 'New York',
    tags: trade.tags || [],
    notes: trade.notes ?? null,
    chart_url: trade.chartUrl ?? null,
  };
  if (userId) {
    data.user_id = userId;
  }
  return data;
};

export const fromDbTrade = (row: DbRow): Trade => ({
  id: stringFromDb(row.id),
  ticket: stringFromDb(row.ticket),
  accountId: stringFromDb(row.account_id),
  symbol: stringFromDb(row.symbol, 'EURUSD'),
  direction: enumFromDb(row.direction, ['BUY', 'SELL'] as const, 'BUY'),
  lotSize: Number(row.lot_size) || 0,
  openPrice: Number(row.open_price) || 0,
  closePrice: Number(row.close_price) || 0,
  stopLoss: row.stop_loss != null ? Number(row.stop_loss) : undefined,
  takeProfit: row.take_profit != null ? Number(row.take_profit) : undefined,
  pips: Number(row.pips) || 0,
  grossPnl: Number(row.gross_pnl) || 0,
  commission: Number(row.commission) || 0,
  swap: Number(row.swap) || 0,
  netPnl: Number(row.net_pnl) || 0,
  rMultiple: row.r_multiple != null ? Number(row.r_multiple) : undefined,
  status: enumFromDb(row.status, ['WIN', 'LOSS', 'BE'] as const, 'BE'),
  openTime: stringFromDb(row.open_time, new Date().toISOString()),
  closeTime: stringFromDb(row.close_time, new Date().toISOString()),
  session: enumFromDb(row.session, ['London', 'New York', 'Asian', 'Overlap'] as const, 'New York'),
  tags: Array.isArray(row.tags) ? row.tags.filter(isTradeTag) : [],
  notes: stringFromDb(row.notes) || undefined,
  chartUrl: stringFromDb(row.chart_url) || undefined,
});

// Helper to check if error is due to missing column (e.g. user_id before migration)
const isMissingColumnError = (error: unknown) => {
  if (typeof error !== 'object' || error === null) return false;
  const details = error as Record<string, unknown>;
  const message = typeof details.message === 'string' ? details.message : '';
  return (
    details.code === 'PGRST204' ||
    details.code === '42703' ||
    message.includes('schema cache') ||
    message.includes('does not exist')
  );
};

// --- Database Operations ---

type SupabaseFetchResult<T> = { data: T[]; error: string | null };

const getFetchErrorMessage = (error: unknown): string => {
  if (error instanceof Error) {
    return error.message;
  }
  if (typeof error === 'object' && error !== null && 'message' in error && typeof error.message === 'string') {
    return error.message;
  }
  return String(error);
};

export async function fetchAccountsFromSupabase(
  userId?: string
): Promise<SupabaseFetchResult<TradingAccount>> {
  if (!userId) {
    return { data: [], error: 'Cannot fetch accounts without an authenticated user ID.' };
  }

  try {
    const { data, error } = await supabase
      .from('accounts')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: true });

    if (error) {
      if (isMissingColumnError(error)) {
        console.warn(
          'Supabase accounts table is missing user_id column or RLS is not configured yet. Run supabase/schema.sql to enable multi-user data isolation.'
        );
      } else {
        console.error('Error fetching user accounts from Supabase:', error);
      }
      return { data: [], error: getFetchErrorMessage(error) };
    }

    if (!Array.isArray(data)) {
      return { data: [], error: 'Supabase returned an invalid accounts response.' };
    }

    return { data: data.map(fromDbAccount), error: null };
  } catch (err) {
    console.error('Unexpected error fetching accounts from Supabase:', err);
    return { data: [], error: getFetchErrorMessage(err) };
  }
}

export async function fetchTradesFromSupabase(userId?: string): Promise<SupabaseFetchResult<Trade>> {
  if (!userId) {
    return { data: [], error: 'Cannot fetch trades without an authenticated user ID.' };
  }

  try {
    const { data, error } = await supabase
      .from('trades')
      .select('*')
      .eq('user_id', userId)
      .order('close_time', { ascending: false });

    if (error) {
      if (isMissingColumnError(error)) {
        console.warn(
          'Supabase trades table is missing user_id column or RLS is not configured yet. Run supabase/schema.sql to enable multi-user data isolation.'
        );
      } else {
        console.error('Error fetching user trades from Supabase:', error);
      }
      return { data: [], error: getFetchErrorMessage(error) };
    }

    if (!Array.isArray(data)) {
      return { data: [], error: 'Supabase returned an invalid trades response.' };
    }

    return { data: data.map(fromDbTrade), error: null };
  } catch (err) {
    console.error('Unexpected error fetching trades from Supabase:', err);
    return { data: [], error: getFetchErrorMessage(err) };
  }
}

export async function saveAccountToSupabase(account: TradingAccount, userId?: string): Promise<boolean> {
  if (!userId) {
    console.warn('Cannot save account without authenticated userId');
    return false;
  }

  try {
    const { error } = await supabase.from('accounts').upsert(toDbAccount(account, userId));
    if (error) {
      if (isMissingColumnError(error)) {
        console.warn(
          'Supabase accounts table is missing user_id column. Run supabase/schema.sql in your Supabase SQL Editor.'
        );
      } else {
        console.error('Error saving account to Supabase:', error);
      }
      return false;
    }
    return true;
  } catch (err) {
    console.error('Unexpected error saving account to Supabase:', err);
    return false;
  }
}

export async function deleteAccountFromSupabase(accountId: string, userId?: string): Promise<boolean> {
  try {
    let query = supabase.from('accounts').delete().eq('id', accountId);
    if (userId) {
      query = query.eq('user_id', userId);
    }
    const { error } = await query;
    if (error) {
      console.error('Error deleting account from Supabase:', error);
      return false;
    }
    return true;
  } catch (err) {
    console.error('Unexpected error deleting account from Supabase:', err);
    return false;
  }
}

export async function saveTradeToSupabase(trade: Trade, userId?: string): Promise<boolean> {
  if (!userId) {
    console.warn('Cannot save trade without authenticated userId');
    return false;
  }

  try {
    const { error } = await supabase.from('trades').upsert(toDbTrade(trade, userId));
    if (error) {
      if (isMissingColumnError(error)) {
        console.warn(
          'Supabase trades table is missing user_id column. Run supabase/schema.sql in your Supabase SQL Editor.'
        );
      } else {
        console.error('Error saving trade to Supabase:', error);
      }
      return false;
    }
    return true;
  } catch (err) {
    console.error('Unexpected error saving trade to Supabase:', err);
    return false;
  }
}

export async function saveTradesBatchToSupabase(trades: Trade[], userId?: string): Promise<boolean> {
  if (!userId || trades.length === 0) return true;
  try {
    const rows = trades.map((t) => toDbTrade(t, userId));
    const { error } = await supabase.from('trades').upsert(rows);
    if (error) {
      if (isMissingColumnError(error)) {
        console.warn(
          'Supabase trades table is missing user_id column. Run supabase/schema.sql in your Supabase SQL Editor.'
        );
      } else {
        console.error('Error batch saving trades to Supabase:', error);
      }
      return false;
    }
    return true;
  } catch (err) {
    console.error('Unexpected error batch saving trades to Supabase:', err);
    return false;
  }
}

export async function deleteTradeFromSupabase(tradeId: string, userId?: string): Promise<boolean> {
  try {
    let query = supabase.from('trades').delete().eq('id', tradeId);
    if (userId) {
      query = query.eq('user_id', userId);
    }
    const { error } = await query;
    if (error) {
      console.error('Error deleting trade from Supabase:', error);
      return false;
    }
    return true;
  } catch (err) {
    console.error('Unexpected error deleting trade from Supabase:', err);
    return false;
  }
}

export async function updateAccountBalanceInSupabase(
  accountId: string,
  newBalance: number,
  userId?: string
): Promise<boolean> {
  try {
    let query = supabase
      .from('accounts')
      .update({ current_balance: newBalance })
      .eq('id', accountId);

    if (userId) {
      query = query.eq('user_id', userId);
    }

    const { error } = await query;
    if (error) {
      console.error('Error updating account balance in Supabase:', error);
      return false;
    }
    return true;
  } catch (err) {
    console.error('Unexpected error updating account balance in Supabase:', err);
    return false;
  }
}

export async function rotateAccountSyncKeyInSupabase(
  accountId: string,
  userId: string
): Promise<string | null> {
  if (!accountId || !userId) {
    console.warn('Cannot rotate sync API key without accountId and authenticated userId');
    return null;
  }

  try {
    const { data, error } = await supabase.rpc('rotate_account_sync_key', {
      p_account_id: accountId,
    });

    if (error) {
      console.error('Error rotating account sync API key in Supabase:', error);
      return null;
    }

    return typeof data === 'string' && data.length > 0 ? data : null;
  } catch (err) {
    console.error('Unexpected error rotating account sync API key in Supabase:', err);
    return null;
  }
}
