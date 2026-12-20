import 'server-only';

import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';
import { calculatePips, calculateRMultiple } from './forex-math';
import { NormalizedMetaApiDeal } from './metaapi';
import { Direction } from '../types/trade';

export interface MetaApiRouteContext {
  supabase: SupabaseClient;
  userId: string;
}

export interface MetaApiAccountRow extends Record<string, unknown> {
  id: string;
  user_id: string;
  sync_api_key: string | null;
  metaapi_account_id: string | null;
  metaapi_region: string | null;
  last_synced_at: string | null;
}

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

export async function authenticateMetaApiRequest(
  request: Request
): Promise<{ context: MetaApiRouteContext | null; response: NextResponse | null }> {
  const authorization = request.headers.get('authorization') || '';
  const match = /^Bearer\s+(.+)$/i.exec(authorization);
  const accessToken = match?.[1]?.trim();

  if (!accessToken) {
    return {
      context: null,
      response: NextResponse.json({ error: 'Unauthorized.' }, { status: 401 }),
    };
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseKey =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!supabaseUrl || !supabaseKey) {
    return {
      context: null,
      response: NextResponse.json(
        { error: 'Supabase authentication is not configured.' },
        { status: 503 }
      ),
    };
  }

  const client = createClient(supabaseUrl, supabaseKey, {
    auth: {
      autoRefreshToken: false,
      detectSessionInUrl: false,
      persistSession: false,
    },
    global: {
      headers: { Authorization: `Bearer ${accessToken}` },
    },
  });

  try {
    const { data, error } = await client.auth.getUser(accessToken);
    if (error || !data.user) {
      return {
        context: null,
        response: NextResponse.json({ error: 'Unauthorized.' }, { status: 401 }),
      };
    }

    return {
      context: { supabase: client, userId: data.user.id },
      response: null,
    };
  } catch {
    return {
      context: null,
      response: NextResponse.json(
        { error: 'Unable to validate authentication.' },
        { status: 503 }
      ),
    };
  }
}

export function metaApiUnavailableResponse(): NextResponse | null {
  if (
    process.env.NEXT_PUBLIC_METAAPI_ENABLED !== 'true' ||
    !process.env.METAAPI_TOKEN?.trim()
  ) {
    return NextResponse.json(
      { error: 'MetaApi synchronization is not available.' },
      { status: 503 }
    );
  }
  return null;
}

export async function getOwnedMetaApiAccount(
  context: MetaApiRouteContext,
  accountId: string
): Promise<{
  account: MetaApiAccountRow | null;
  response: NextResponse | null;
}> {
  const { data, error } = await context.supabase
    .from('accounts')
    .select(
      'id, user_id, sync_api_key, metaapi_account_id, metaapi_region, last_synced_at'
    )
    .eq('id', accountId)
    .maybeSingle();

  if (error) {
    return {
      account: null,
      response: NextResponse.json(
        { error: 'Unable to access the requested account.' },
        { status: 500 }
      ),
    };
  }

  if (!isRecord(data) || data.user_id !== context.userId) {
    return {
      account: null,
      response: NextResponse.json(
        { error: 'The requested account is not owned by this user.' },
        { status: 403 }
      ),
    };
  }

  return { account: data as MetaApiAccountRow, response: null };
}

export async function updateOwnedMetaApiAccount(
  context: MetaApiRouteContext,
  accountId: string,
  values: Record<string, unknown>
): Promise<void> {
  const { data, error } = await context.supabase
    .from('accounts')
    .update(values)
    .eq('id', accountId)
    .eq('user_id', context.userId)
    .select('id')
    .maybeSingle();

  if (error || !data) {
    throw new Error('Unable to update account synchronization metadata.');
  }
}

export async function readJsonObject(
  request: Request
): Promise<Record<string, unknown> | null> {
  try {
    const body: unknown = await request.json();
    return isRecord(body) ? body : null;
  } catch {
    return null;
  }
}

export function parseLookbackDays(value: unknown): number | null {
  if (value === undefined) return 14;
  return typeof value === 'number' &&
    Number.isSafeInteger(value) &&
    value > 0
    ? value
    : null;
}

const getMarketSession = (date: Date): string => {
  const utcHour = date.getUTCHours();
  if (utcHour >= 7 && utcHour < 12) return 'London';
  if (utcHour >= 12 && utcHour < 16) return 'Overlap';
  if (utcHour >= 16 && utcHour < 21) return 'New York';
  return 'Asian';
};

export async function ingestMetaApiDeals(
  context: MetaApiRouteContext,
  account: MetaApiAccountRow,
  deals: NormalizedMetaApiDeal[]
): Promise<number> {
  const syncApiKey = account.sync_api_key;
  if (!syncApiKey) {
    throw new Error('Account synchronization is not configured.');
  }

  let syncedCount = 0;
  for (const deal of deals) {
    if (!deal.ticket.trim() || !deal.symbol.trim()) continue;

    const direction: Direction = deal.direction === 'LONG' ? 'BUY' : 'SELL';
    const closeDate = new Date(deal.close_time);
    const openDate = new Date(deal.open_time);
    const grossPnl = deal.pnl - deal.commission - deal.swap;
    const netPnl = deal.pnl;
    const pips = calculatePips(
      deal.symbol,
      direction,
      deal.entry_price,
      deal.exit_price
    );
    const rMultiple = calculateRMultiple(
      direction,
      deal.entry_price,
      deal.exit_price,
      deal.sl ?? undefined
    );

    const { error } = await context.supabase.rpc('ingest_mt_trade', {
      p_api_key: syncApiKey,
      p_trade: {
        ticket: deal.ticket,
        account_id: account.id,
        symbol: deal.symbol,
        direction,
        lot_size: deal.lot_size,
        open_price: deal.entry_price,
        close_price: deal.exit_price,
        stop_loss: deal.sl,
        take_profit: deal.tp,
        pips,
        gross_pnl: grossPnl,
        commission: deal.commission,
        swap: deal.swap,
        net_pnl: netPnl,
        r_multiple: rMultiple ?? null,
        status: netPnl > 0 ? 'WIN' : netPnl < 0 ? 'LOSS' : 'BE',
        open_time: openDate.toISOString(),
        close_time: closeDate.toISOString(),
        session: getMarketSession(closeDate),
        tags: [{ id: 'tag-metaapi-auto', name: 'MetaApi Cloud Sync', type: 'CUSTOM' }],
        notes: deal.notes || 'Automatically captured from MetaApi Cloud.',
      },
    });

    if (error) {
      throw new Error('Unable to ingest MetaApi trades.');
    }
    syncedCount += 1;
  }

  return syncedCount;
}
