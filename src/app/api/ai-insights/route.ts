import 'server-only';

import { NextRequest, NextResponse } from 'next/server';
import { authenticateMetaApiRequest } from '../../../lib/metaapi-route';

export const dynamic = 'force-dynamic';

type InsightPayload = {
  scope: string;
  totalTrades: number;
  winRate: number;
  netPnl: number;
  profitFactor: number;
  avgWin: number;
  avgLoss: number;
  largestWin: number;
  largestLoss: number;
  maxWinStreak: number;
  maxLossStreak: number;
  bySymbol: Record<string, { trades: number; winRate: number; netPnl: number }>;
  byDirection: Record<string, { trades: number; winRate: number; netPnl: number }>;
  byWeekday: Record<string, { trades: number; winRate: number; netPnl: number }>;
  bySession: Record<string, { trades: number; winRate: number; netPnl: number }>;
  setups: Array<{ name: string; trades: number; winRate: number; netPnl: number }>;
  mistakes: Array<{ name: string; trades: number; winRate: number }>;
  recentTrades: Array<{
    symbol: string;
    side: 'BUY' | 'SELL';
    pnl: number;
    outcome: 'WIN' | 'LOSS' | 'BE';
    dayOfWeek: string;
    session?: 'London' | 'New York' | 'Asian' | 'Overlap';
    setup?: string;
    mistake?: string;
    rMultiple?: number;
  }>;
};

type Insights = {
  headline: string;
  summary: string;
  strengths: string[];
  leaks: string[];
  actionRules: string[];
  focusMetric: string;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const SUMMARY_KEYS = [
  'scope',
  'totalTrades',
  'winRate',
  'netPnl',
  'profitFactor',
  'avgWin',
  'avgLoss',
  'largestWin',
  'largestLoss',
  'maxWinStreak',
  'maxLossStreak',
  'bySymbol',
  'byDirection',
  'byWeekday',
  'bySession',
  'setups',
  'mistakes',
  'recentTrades',
] as const;

function finiteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function validBreakdown(value: unknown): value is Record<string, { trades: number; winRate: number; netPnl: number }> {
  if (!isRecord(value) || Object.keys(value).length > 20) return false;
  return Object.entries(value).every(([key, item]) =>
    typeof key === 'string'
    && key.length > 0
    && key.length <= 40
    && isRecord(item)
    && finiteNumber(item.trades)
    && finiteNumber(item.winRate)
    && finiteNumber(item.netPnl)
  );
}

function validatePayload(value: unknown): InsightPayload | null {
  if (!isRecord(value) || Object.keys(value).length > SUMMARY_KEYS.length) return null;
  if (Object.keys(value).some((key) => !(SUMMARY_KEYS as readonly string[]).includes(key))) return null;
  if (
    typeof value.scope !== 'string'
    || value.scope.length > 40
    || ![
      'totalTrades', 'winRate', 'netPnl', 'profitFactor', 'avgWin', 'avgLoss',
      'largestWin', 'largestLoss', 'maxWinStreak', 'maxLossStreak',
    ].every((key) => finiteNumber(value[key]))
    || !validBreakdown(value.bySymbol)
    || !validBreakdown(value.byDirection)
    || !validBreakdown(value.byWeekday)
    || !validBreakdown(value.bySession)
  ) return null;

  if (!Array.isArray(value.setups) || value.setups.length > 20) return null;
  if (!value.setups.every((item) =>
    isRecord(item)
    && typeof item.name === 'string' && item.name.length <= 40
    && finiteNumber(item.trades) && finiteNumber(item.winRate) && finiteNumber(item.netPnl)
  )) return null;

  if (!Array.isArray(value.mistakes) || value.mistakes.length > 20) return null;
  if (!value.mistakes.every((item) =>
    isRecord(item)
    && typeof item.name === 'string' && item.name.length <= 40
    && finiteNumber(item.trades) && finiteNumber(item.winRate)
  )) return null;

  if (!Array.isArray(value.recentTrades) || value.recentTrades.length > 25) return null;
  const allowedTradeKeys = new Set(['symbol', 'side', 'pnl', 'outcome', 'dayOfWeek', 'session', 'setup', 'mistake', 'rMultiple']);
  if (!value.recentTrades.every((item) => {
    if (!isRecord(item) || Object.keys(item).some((key) => !allowedTradeKeys.has(key))) return false;
    return typeof item.symbol === 'string'
      && item.symbol.length <= 20
      && (item.side === 'BUY' || item.side === 'SELL')
      && finiteNumber(item.pnl)
      && (item.outcome === 'WIN' || item.outcome === 'LOSS' || item.outcome === 'BE')
      && typeof item.dayOfWeek === 'string'
      && item.dayOfWeek.length <= 20
      && (item.session === undefined || ['London', 'New York', 'Asian', 'Overlap'].includes(item.session as string))
      && (item.setup === undefined || (typeof item.setup === 'string' && item.setup.length <= 40))
      && (item.mistake === undefined || (typeof item.mistake === 'string' && item.mistake.length <= 40))
      && (item.rMultiple === undefined || finiteNumber(item.rMultiple));
  })) return null;

  return value as unknown as InsightPayload;
}

function extractTextSteps(response: unknown): string {
  if (!isRecord(response) || !Array.isArray(response.steps)) return '';
  const parts: string[] = [];
  for (const step of response.steps) {
    if (!isRecord(step) || step.type !== 'model_output' || !Array.isArray(step.content)) continue;
    for (const item of step.content) {
      if (isRecord(item) && item.type === 'text' && typeof item.text === 'string') {
        parts.push(item.text);
      }
    }
  }
  return parts.join('\n').trim();
}

function validateInsights(value: unknown): value is Insights {
  if (!isRecord(value)) return false;
  return typeof value.headline === 'string'
    && typeof value.summary === 'string'
    && Array.isArray(value.strengths) && value.strengths.every((item) => typeof item === 'string')
    && Array.isArray(value.leaks) && value.leaks.every((item) => typeof item === 'string')
    && Array.isArray(value.actionRules) && value.actionRules.every((item) => typeof item === 'string')
    && typeof value.focusMetric === 'string';
}

async function generateInsightsWithGemini(summary: InsightPayload, apiKey: string): Promise<Insights> {
  const systemInstruction =
    'Direct, concise trading performance coach. Analyze ONLY the provided pre-computed statistics and anonymized trade sample. Do not invent or recalculate conflicting figures. Be candid and specific about leaks, sizing, overtrading, and streak patterns. Give actionable rules and avoid generic filler or financial-advice disclaimers.';

  const responseFormat = {
    type: 'text',
    mime_type: 'application/json',
    schema: {
      type: 'object',
      properties: {
        headline: { type: 'string' },
        summary: { type: 'string' },
        strengths: { type: 'array', items: { type: 'string' } },
        leaks: { type: 'array', items: { type: 'string' } },
        actionRules: { type: 'array', items: { type: 'string' } },
        focusMetric: { type: 'string' },
      },
      required: ['headline', 'summary', 'strengths', 'leaks', 'actionRules', 'focusMetric'],
    },
  };

  const upstream = await fetch('https://generativelanguage.googleapis.com/v1beta/interactions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey,
    },
    body: JSON.stringify({
      model: 'gemini-3.5-flash-lite',
      store: false,
      system_instruction: systemInstruction,
      input: JSON.stringify(summary),
      response_format: responseFormat,
    }),
  });

  if (!upstream.ok) {
    const status = upstream.status;
    let safeDetail = '';
    try {
      const body: unknown = await upstream.json();
      if (isRecord(body) && isRecord(body.error) && typeof body.error.message === 'string') {
        safeDetail = body.error.message.slice(0, 160);
      }
    } catch {
      safeDetail = '';
    }
    if (status === 429) throw Object.assign(new Error('Free-tier rate limit reached. Wait a moment, then retry.'), { status: 429 });
    if (status === 401 || status === 403) throw Object.assign(new Error('Gemini API key is invalid or the Gemini API is not activated.'), { status });
    console.error('Gemini request failed', { status, detail: safeDetail });
    throw Object.assign(new Error('AI analysis is temporarily unavailable.'), { status: 502 });
  }

  const data: unknown = await upstream.json();
  const text = extractTextSteps(data);
  if (!text) throw new Error('Gemini returned no text output.');

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('Gemini returned malformed JSON.');
  }
  if (!validateInsights(parsed)) throw new Error('Gemini returned an invalid insights object.');
  return parsed;
}

export async function POST(request: NextRequest) {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return NextResponse.json(
      { error: 'GEMINI_API_KEY is missing. Set GEMINI_API_KEY in .env.local or the Vercel environment variables.' },
      { status: 500 }
    );
  }

  const { context, response } = await authenticateMetaApiRequest(request);
  if (!context || response) {
    return response ?? NextResponse.json({ error: 'Unauthorized.' }, { status: 401 });
  }

  const contentLength = request.headers.get('content-length');
  if (contentLength && Number(contentLength) > 64_000) {
    return NextResponse.json({ error: 'Payload too large.' }, { status: 413 });
  }

  let body: unknown;
  try {
    const rawBody = await request.text();
    if (rawBody.length > 64_000) {
      return NextResponse.json({ error: 'Payload too large.' }, { status: 413 });
    }
    body = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: 'Invalid payload. Body must be valid JSON.' }, { status: 400 });
  }
  const summary = validatePayload(body);
  if (!summary) {
    return NextResponse.json({ error: 'Invalid payload. Unsupported or malformed trade summary fields.' }, { status: 400 });
  }

  try {
    const insights = await generateInsightsWithGemini(summary, apiKey);
    return NextResponse.json({ insights, generatedAt: new Date().toISOString() });
  } catch (error) {
    const status = typeof error === 'object' && error !== null && 'status' in error
      ? Number((error as { status: number }).status)
      : 502;
    const message = error instanceof Error ? error.message : 'AI analysis is temporarily unavailable.';
    return NextResponse.json({ error: message }, { status: status >= 400 && status < 600 ? status : 502 });
  }
}
