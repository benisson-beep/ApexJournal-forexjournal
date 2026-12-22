'use client';

import React, { useMemo, useState } from 'react';
import { Sparkles } from 'lucide-react';
import { Trade } from '../../types/trade';
import { calculateAccountStats } from '../../lib/forex-math';
import { calculateMistakeAnalytics, calculateSetupAnalytics } from '../../lib/analytics-math';
import { supabase } from '../../lib/supabase';

interface AiTradeReviewProps {
  trades: Trade[];
  scopeLabel: 'All Active Accounts' | 'Selected Account';
}

type Insights = {
  headline: string;
  summary: string;
  strengths: string[];
  leaks: string[];
  actionRules: string[];
  focusMetric: string;
};

type BreakdownItem = { trades: number; winRate: number; netPnl: number };

function breakdown(
  trades: Trade[],
  getKey: (trade: Trade) => string
): Record<string, BreakdownItem> {
  const map = new Map<string, { trades: number; wins: number; netPnl: number }>();
  for (const trade of trades) {
    const key = getKey(trade).trim() || 'Unknown';
    const item = map.get(key) || { trades: 0, wins: 0, netPnl: 0 };
    item.trades += 1;
    item.wins += trade.netPnl > 0 ? 1 : 0;
    item.netPnl += trade.netPnl;
    map.set(key, item);
  }
  return Object.fromEntries(Array.from(map.entries()).map(([key, item]) => [
    key,
    {
      trades: item.trades,
      winRate: Number(((item.wins / item.trades) * 100).toFixed(1)),
      netPnl: Number(item.netPnl.toFixed(2)),
    },
  ]));
}

function getStreaks(trades: Trade[]) {
  const chronological = [...trades].sort(
    (a, b) => new Date(a.closeTime).getTime() - new Date(b.closeTime).getTime()
  );
  let win = 0;
  let loss = 0;
  let maxWin = 0;
  let maxLoss = 0;
  for (const trade of chronological) {
    if (trade.netPnl > 0) {
      win += 1;
      loss = 0;
      maxWin = Math.max(maxWin, win);
    } else if (trade.netPnl < 0) {
      loss += 1;
      win = 0;
      maxLoss = Math.max(maxLoss, loss);
    }
  }
  return { maxWin, maxLoss };
}

export const AiTradeReview: React.FC<AiTradeReviewProps> = ({ trades, scopeLabel }) => {
  const [insights, setInsights] = useState<Insights | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [generatedAt, setGeneratedAt] = useState('');
  const [analyzedKey, setAnalyzedKey] = useState('');

  const summary = useMemo(() => {
    const stats = calculateAccountStats(trades);
    const streaks = getStreaks(trades);
    const setups = calculateSetupAnalytics(trades);
    const mistakeStats = calculateMistakeAnalytics(trades).mistakes;
    const chronological = [...trades].sort(
      (a, b) => new Date(b.closeTime).getTime() - new Date(a.closeTime).getTime()
    );

    const wins = trades.filter((trade) => trade.netPnl > 0);
    const losses = trades.filter((trade) => trade.netPnl < 0);
    const largestWin = wins.length ? Math.max(...wins.map((trade) => trade.netPnl)) : 0;
    const largestLoss = losses.length ? Math.max(...losses.map((trade) => Math.abs(trade.netPnl))) : 0;

    return {
      scope: scopeLabel,
      totalTrades: stats.totalTrades,
      winRate: stats.winRate,
      netPnl: stats.netPnl,
      profitFactor: stats.profitFactor,
      avgWin: stats.avgWin,
      avgLoss: stats.avgLoss,
      largestWin: Number(largestWin.toFixed(2)),
      largestLoss: Number(largestLoss.toFixed(2)),
      maxWinStreak: streaks.maxWin,
      maxLossStreak: streaks.maxLoss,
      bySymbol: breakdown(trades, (trade) => trade.symbol),
      byDirection: breakdown(trades, (trade) => trade.direction),
      byWeekday: breakdown(trades, (trade) =>
        Number.isNaN(new Date(trade.closeTime).getTime())
          ? 'Unknown'
          : new Date(trade.closeTime).toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' })
      ),
      bySession: breakdown(trades, (trade) => trade.session),
      setups: setups.slice(0, 20).map((item) => ({
        name: item.name,
        trades: item.tradeCount,
        winRate: item.winRate,
        netPnl: item.netPnl,
      })),
      mistakes: mistakeStats.slice(0, 20).map((item) => ({
        name: item.name,
        trades: item.tradeCount,
        winRate: item.winRate,
      })),
      recentTrades: chronological.slice(0, 25).map((trade) => {
        const setupTag = trade.tags.find((tag) => tag.type === 'SETUP');
        const mistakeTag = trade.tags.find((tag) => tag.type === 'MISTAKE');
        const date = new Date(trade.closeTime);
        const dayOfWeek = Number.isNaN(date.getTime())
          ? 'Unknown'
          : date.toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' });
        return {
          symbol: trade.symbol,
          side: trade.direction,
          pnl: Number(trade.netPnl.toFixed(2)),
          outcome: trade.status,
          dayOfWeek,
          session: trade.session,
          setup: setupTag?.name,
          mistake: mistakeTag?.name,
          rMultiple: trade.rMultiple,
        };
      }),
    };
  }, [trades, scopeLabel]);

  const closedTradeCount = summary.totalTrades;
  const currentKey = `${scopeLabel}:${closedTradeCount}`;
  const stale = Boolean(insights && analyzedKey && analyzedKey !== currentKey);

  async function analyze() {
    setLoading(true);
    setError('');
    try {
      const { data } = await supabase.auth.getSession();
      const accessToken = data.session?.access_token;
      const response = await fetch('/api/ai-insights', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        },
        body: JSON.stringify(summary),
      });
      const dataBody: unknown = await response.json();
      if (!response.ok) {
        const message =
          typeof dataBody === 'object' && dataBody !== null && 'error' in dataBody
            ? String((dataBody as { error: unknown }).error)
            : 'AI analysis failed.';
        throw new Error(message);
      }
      if (
        typeof dataBody !== 'object'
        || dataBody === null
        || !('insights' in dataBody)
        || !('generatedAt' in dataBody)
      ) throw new Error('AI analysis returned an invalid response.');
      setInsights((dataBody as { insights: Insights }).insights);
      setGeneratedAt(String((dataBody as { generatedAt: unknown }).generatedAt));
      setAnalyzedKey(currentKey);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'AI analysis failed.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="bg-bg-surface border border-border-subtle rounded-lg p-5">
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
        <div>
          <h3 className="text-[11px] font-heading font-medium text-text-muted uppercase tracking-[0.06em]">
            AI Trade Review
          </h3>
          <p className="mt-1 text-xs text-text-secondary">
            Focused review of the current filtered trade sample.
          </p>
        </div>
        <button
          type="button"
          onClick={analyze}
          disabled={loading || closedTradeCount < 3}
          className="inline-flex items-center justify-center gap-2 rounded-md bg-accent px-3.5 py-2 text-xs font-medium text-accent-foreground disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Sparkles className="h-3.5 w-3.5" />
          {loading ? 'Analyzing...' : stale && insights ? 'Re-analyze' : 'Analyze My Trades'}
        </button>
      </div>

      {closedTradeCount < 3 && (
        <p className="mt-4 text-xs text-text-muted">
          Add at least 3 closed trades in this scope to run an AI review.
        </p>
      )}

      {stale && insights && (
        <div className="mt-4 border border-border-subtle rounded-md px-3 py-2 text-xs text-text-secondary">
          Results are stale for the changed scope or trade count.
        </div>
      )}

      {error && (
        <div className="mt-4 flex items-center justify-between gap-3 border border-border-subtle rounded-md px-3 py-2.5">
          <span className="text-xs text-text-secondary">{error}</span>
          <button type="button" onClick={analyze} disabled={loading} className="text-xs text-text-primary font-medium">
            Retry
          </button>
        </div>
      )}

      {loading && (
        <div className="mt-5 border-t border-border-subtle pt-4">
          <p className="text-xs text-text-secondary">Reviewing performance statistics...</p>
        </div>
      )}

      {insights && !loading && (
        <div className="mt-5 border-t border-border-subtle pt-4">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h4 className="text-sm font-medium text-text-primary">{insights.headline}</h4>
              <p className="mt-1.5 text-xs leading-relaxed text-text-secondary">{insights.summary}</p>
            </div>
            {generatedAt && (
              <span className="shrink-0 font-mono text-[10px] text-text-muted tabular-nums">
                {new Date(generatedAt).toLocaleString()}
              </span>
            )}
          </div>

          <div className="mt-5 grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div>
              <h5 className="text-[11px] font-medium text-text-muted uppercase tracking-[0.06em]">Strengths</h5>
              <ul className="mt-2 space-y-1.5 text-xs text-text-secondary">
                {insights.strengths.map((item, index) => <li key={index}>{item}</li>)}
              </ul>
            </div>
            <div>
              <h5 className="text-[11px] font-medium text-text-muted uppercase tracking-[0.06em]">Biggest Leaks</h5>
              <ul className="mt-2 space-y-1.5 text-xs text-text-secondary">
                {insights.leaks.map((item, index) => <li key={index}>{item}</li>)}
              </ul>
            </div>
            <div>
              <h5 className="text-[11px] font-medium text-text-muted uppercase tracking-[0.06em]">Next 3 Rules</h5>
              <ol className="mt-2 space-y-1.5 text-xs text-text-secondary">
                {insights.actionRules.map((item, index) => <li key={index}>{index + 1}. {item}</li>)}
              </ol>
            </div>
          </div>

          <div className="mt-5 border-t border-border-subtle pt-3">
            <h5 className="text-[11px] font-medium text-text-muted uppercase tracking-[0.06em]">Focus Metric</h5>
            <p className="mt-1.5 text-xs font-mono tabular-nums text-text-primary">{insights.focusMetric}</p>
          </div>
        </div>
      )}

      <p className="mt-4 text-[11px] text-text-muted">
        This analysis sends anonymized trade statistics only; no account IDs or notes are sent.
      </p>
    </section>
  );
};
