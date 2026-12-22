'use client';

import React from 'react';
import { Trade, TradingAccount, AccountStats } from '../../types/trade';
import { KpiMetrics } from './KpiMetrics';
import { ExecutionStats } from './ExecutionStats';
import { calculateAccountStats } from '../../lib/forex-math';
import { getTradeDateStr } from '../../lib/analytics-math';
import {
  ArrowRight,
  Plus,
  Wallet,
  Zap,
} from 'lucide-react';

interface AccountOverviewProps {
  account?: TradingAccount | null;
  accounts: TradingAccount[];
  stats: AccountStats;
  trades: Trade[];
  initialBalance: number;
  accountLabel: string;
  onViewAllTrades: () => void;
  onOpenSyncModal: () => void;
  selectedDateStr: string | null;
  onNavigateToAccounts?: () => void;
}

export const AccountOverview: React.FC<AccountOverviewProps> = ({
  account,
  accounts,
  stats,
  trades,
  initialBalance,
  accountLabel,
  onViewAllTrades,
  onOpenSyncModal,
  selectedDateStr,
  onNavigateToAccounts,
}) => {
  // Recent 4 executed trades
  const recentTrades = [...trades]
    .sort((a, b) => new Date(b.closeTime).getTime() - new Date(a.closeTime).getTime())
    .slice(0, 4);

  // Calculate KPI stats respecting selectedDateStr filter if one exists
  const kpiStats = React.useMemo(() => {
    if (!selectedDateStr) {
      return stats;
    }
    const filteredTrades = trades.filter((t) => getTradeDateStr(t) === selectedDateStr || t.closeTime.startsWith(selectedDateStr));
    return calculateAccountStats(filteredTrades, initialBalance);
  }, [trades, selectedDateStr, stats, initialBalance]);

  if (!account && accounts.length === 0) {
    return (
      <div className="space-y-6">
        <div className="bg-bg-surface border border-border-subtle rounded-lg p-8 sm:p-12 text-center max-w-2xl mx-auto space-y-4">
          <div className="w-14 h-14 mx-auto rounded-xl bg-blue-500/10 border border-blue-500/20 flex items-center justify-center text-blue-400">
            <Wallet className="w-7 h-7" strokeWidth={1.5} />
          </div>
          <div>
            <h2 className="text-xl font-heading font-bold text-white tracking-tight">
              No Trading Account Connected
            </h2>
            <p className="text-xs sm:text-sm text-slate-400 mt-2 max-w-md mx-auto leading-relaxed">
              Connect your MT4/MT5 broker, evaluation account, or live portfolio to begin journaling executions and tracking performance.
            </p>
          </div>
          <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
            {onNavigateToAccounts && (
              <button
                onClick={onNavigateToAccounts}
                className="flex items-center gap-2 bg-blue-600 hover:bg-blue-500 active:bg-blue-700 text-white font-medium text-xs px-4 py-2.5 rounded-md transition-colors cursor-pointer"
              >
                <Plus className="w-4 h-4" strokeWidth={2} />
                <span>Configure Trading Account</span>
              </button>
            )}
            <button
              onClick={onOpenSyncModal}
              className="flex items-center gap-2 bg-[#18181E] hover:bg-[#22222a] border border-white/[0.08] text-slate-200 font-medium text-xs px-4 py-2.5 rounded-md transition-colors cursor-pointer"
            >
              <Zap className="w-4 h-4 text-slate-400" strokeWidth={1.5} />
              <span>Connect EA Webhook</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Account and period KPIs */}
      <KpiMetrics stats={kpiStats} initialBalance={initialBalance} />

      {/* Execution stats */}
      <ExecutionStats trades={trades} accountLabel={accountLabel} />

      {/* Recent executions */}
      <div className="bg-bg-surface border border-border-subtle rounded-lg overflow-hidden">
        <div className="p-3.5 px-4 border-b border-border-subtle flex items-center justify-between bg-bg-elevated">
          <div>
            <h3 className="text-[11px] font-medium font-heading text-text-muted uppercase tracking-[0.06em]">
              Recent Executions
            </h3>
          </div>

          <button
            onClick={onViewAllTrades}
            className="flex items-center gap-1 text-xs font-medium text-blue-400 hover:text-blue-300 transition-colors cursor-pointer"
          >
            <span>Full Execution Log ({trades.length} Deals)</span>
            <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.5} />
          </button>
        </div>

        {recentTrades.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-500">
            No trades logged for this account yet.
          </div>
        ) : (
          <div className="divide-y divide-border-subtle text-xs">
            {recentTrades.map((t) => {
              const isWin = t.netPnl > 0;
              return (
                <div
                  key={t.id}
                  className="p-2.5 px-4 flex items-center justify-between hover:bg-bg-elevated transition-colors"
                >
                  <div className="flex items-center gap-3">
                    <span className="font-bold text-text-primary font-mono">{t.symbol}</span>
                    <span
                      className={`text-[10px] font-mono px-1.5 py-0.5 rounded-md uppercase border ${
                        t.direction === 'BUY'
                          ? 'bg-pnl-profit/10 text-pnl-profit border-pnl-profit/25'
                          : 'bg-pnl-loss/10 text-pnl-loss border-pnl-loss/25'
                      }`}
                    >
                      {t.direction} {t.lotSize}L
                    </span>
                    <span className="text-[11px] text-text-muted font-mono tabular-nums hidden sm:inline">
                      {t.openPrice} → {t.closePrice}
                    </span>
                  </div>

                  <div className="flex items-center gap-4">
                    <span className="text-text-secondary font-mono hidden md:inline text-[11px]">
                      {t.pips >= 0 ? `+${t.pips}` : t.pips} pips
                    </span>
                    <span
                      className={`font-mono tabular-nums font-medium text-xs px-2 py-0.5 rounded-md border ${
                        isWin
                          ? 'bg-pnl-profit/10 text-pnl-profit border-pnl-profit/25'
                          : 'bg-pnl-loss/10 text-pnl-loss border-pnl-loss/25'
                      }`}
                    >
                      {isWin ? '+' : ''}${t.netPnl.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Big Bottom Action Bar */}
        <div className="p-3.5 bg-bg-elevated border-t border-border-subtle text-center">
          <button
            onClick={onViewAllTrades}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 bg-blue-600 hover:bg-blue-500 active:bg-blue-700 text-white font-medium text-xs px-5 py-2 rounded-md transition-colors cursor-pointer"
          >
            <span>Open Dedicated Trade Execution Log</span>
            <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.5} />
          </button>
        </div>
      </div>
    </div>
  );
};
