import { NextRequest, NextResponse } from 'next/server';
import { calculatePips, calculateRMultiple } from '../../../../lib/forex-math';
import { supabase, fromDbTrade } from '../../../../lib/supabase';
import { Direction, SessionType, Trade } from '../../../../types/trade';

export const dynamic = 'force-dynamic';

/**
 * Helper to determine market session from timestamp
 */
function getMarketSession(date: Date): SessionType {
  const utcHour = date.getUTCHours();
  if (utcHour >= 7 && utcHour < 12) return 'London';
  if (utcHour >= 12 && utcHour < 16) return 'Overlap';
  if (utcHour >= 16 && utcHour < 21) return 'New York';
  return 'Asian';
}

function toNumber(value: unknown): number {
  if (value === null || value === undefined || value === '') return NaN;
  return typeof value === 'number' ? value : parseFloat(String(value));
}

function toDate(value: unknown): Date | null {
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function invalidPayload(message: string) {
  return NextResponse.json({ error: `Invalid payload. ${message}` }, { status: 400 });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * POST /api/sync/trade
 * Endpoint called by the MetaTrader 4 / MetaTrader 5 Expert Advisor
 */
export async function POST(request: NextRequest) {
  try {
    const apiKey = request.headers.get('x-api-key')?.trim();

    if (!apiKey) {
      return NextResponse.json(
        { error: 'Unauthorized. Missing x-api-key header.' },
        { status: 401 }
      );
    }

    let body: Record<string, unknown>;
    try {
      const payload: unknown = await request.json();
      if (!isRecord(payload)) {
        return invalidPayload('Body must be a JSON object.');
      }
      body = payload;
    } catch {
      return invalidPayload('Body must be valid JSON.');
    }

    const {
      ticket,
      symbol,
      type, // 'BUY' | 'SELL' or 0 | 1
      lots,
      open_price,
      close_price,
      sl,
      tp,
      commission = 0,
      swap = 0,
      profit = 0,
      open_time,
      close_time,
      comment = '',
    } = body ?? {};

    if (!ticket || !symbol || open_price === undefined || close_price === undefined) {
      return invalidPayload('Missing ticket, symbol, open_price, or close_price.');
    }

    const numOpenPrice = toNumber(open_price);
    const numClosePrice = toNumber(close_price);
    const numLots = toNumber(lots);

    if (!Number.isFinite(numOpenPrice) || !Number.isFinite(numClosePrice)) {
      return invalidPayload('open_price and close_price must be numbers.');
    }
    if (!Number.isFinite(numLots) || numLots <= 0) {
      return invalidPayload('lots must be a positive number.');
    }

    const direction: Direction =
      type === 1 || String(type).toUpperCase() === 'SELL' ? 'SELL' : 'BUY';

    const parsedSl = toNumber(sl);
    const parsedTp = toNumber(tp);
    const numSl = Number.isFinite(parsedSl) && parsedSl > 0 ? parsedSl : undefined;
    const numTp = Number.isFinite(parsedTp) && parsedTp > 0 ? parsedTp : undefined;

    const numCommission = toNumber(commission) || 0;
    const numSwap = toNumber(swap) || 0;
    const numGrossPnl = toNumber(profit) || 0;
    const numNetPnl = Number((numGrossPnl + numCommission + numSwap).toFixed(2));

    const closeDate = close_time ? toDate(close_time) : new Date();
    if (!closeDate) {
      return invalidPayload('close_time is not a valid date.');
    }

    const openDate = open_time
      ? toDate(open_time)
      : new Date(closeDate.getTime() - 3600000);
    if (!openDate) {
      return invalidPayload('open_time is not a valid date.');
    }

    // Automated Forex calculations
    const pips = calculatePips(String(symbol), direction, numOpenPrice, numClosePrice);
    const rMultiple = calculateRMultiple(direction, numOpenPrice, numClosePrice, numSl);
    const status: Trade['status'] = numNetPnl > 0 ? 'WIN' : numNetPnl < 0 ? 'LOSS' : 'BE';
    const session = getMarketSession(closeDate);

    const ticketStr = String(ticket);
    const commentStr = comment ? String(comment) : '';

    const tags: Trade['tags'] = [
      { id: 'tag-mt-auto', name: 'MT5 Auto-Sync', type: 'CUSTOM' },
      ...(commentStr
        ? [{ id: `tag-mt-${ticketStr}`, name: commentStr, type: 'SETUP' as const }]
        : []),
    ];

    const pTrade = {
      ticket: ticketStr,
      account_id: body.account_id ? String(body.account_id).trim() || null : null,
      symbol: String(symbol).toUpperCase(),
      direction,
      lot_size: numLots,
      open_price: numOpenPrice,
      close_price: numClosePrice,
      stop_loss: numSl ?? null,
      take_profit: numTp ?? null,
      pips,
      gross_pnl: numGrossPnl,
      commission: numCommission,
      swap: numSwap,
      net_pnl: numNetPnl,
      r_multiple: rMultiple ?? null,
      status,
      open_time: openDate.toISOString(),
      close_time: closeDate.toISOString(),
      session,
      tags,
      notes: `Automatically captured from MetaTrader terminal (Ticket #${ticketStr}).`,
    };

    const { data, error } = await supabase.rpc('ingest_mt_trade', {
      p_api_key: apiKey,
      p_trade: pTrade,
    });

    if (error) {
      const message = error.message || '';

      if (message.includes('INVALID_API_KEY')) {
        return NextResponse.json(
          { error: 'Unauthorized. Invalid API key or sync is disabled for this account.' },
          { status: 401 }
        );
      }
      if (message.includes('ACCOUNT_ID_MISMATCH')) {
        return NextResponse.json(
          { error: 'Account ID does not match the provided API key.' },
          { status: 400 }
        );
      }
      if (message.includes('INVALID_PAYLOAD')) {
        return invalidPayload(message);
      }

      console.error('ingest_mt_trade RPC failed:', error);
      return NextResponse.json(
        { error: 'Internal server error processing trade sync.' },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      trade: fromDbTrade(data),
    });
  } catch (error) {
    console.error('Failed to process trade sync webhook:', error);
    return NextResponse.json(
      { error: 'Internal server error processing trade sync.' },
      { status: 500 }
    );
  }
}

/**
 * GET /api/sync/trade
 * Simple health check for the webhook
 */
export async function GET() {
  return NextResponse.json({
    success: true,
    message: 'ApexJournal MT4/MT5 Webhook Active',
  });
}