'use client';

import React from 'react';
import { AccountStats } from '../../types/trade';

interface KpiMetricsProps {
  stats: AccountStats;
  initialBalance?: number;
}

export const KpiMetrics: React.FC<KpiMetricsProps> = ({ stats, initialBalance = 0 }) => {
  const isPnlPositive = stats.netPnl > 0;
  const isPnlNegative = stats.netPnl < 0;

  // Format Net P&L
  const formatNetPnl = () => {
    if (isPnlPositive) {
      return `+$${stats.netPnl.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    }
    if (isPnlNegative) {
      return `-$${Math.abs(stats.netPnl).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    }
    return `$0.00`;
  };

  // Format Profit Factor cleanly without NaN/Infinity
  const renderProfitFactor = () => {
    if (stats.totalTrades === 0) {
      return { value: '0.00', color: 'text-text-primary', note: 'No trades yet' };
    }
    if (stats.losingTrades === 0 && stats.winningTrades > 0) {
      return { value: '∞', color: 'text-text-primary', note: 'Undefeated · 0 losses' };
    }
    if (stats.winningTrades === 0 && stats.losingTrades > 0) {
      return { value: '0.00', color: 'text-text-primary', note: 'No winning trades' };
    }
    const color = 'text-text-primary';
    const note = stats.profitFactor >= 2 ? 'Strong Edge' : stats.profitFactor >= 1 ? 'Profitable' : 'Unprofitable';
    return { value: stats.profitFactor.toFixed(2), color, note };
  };

  const pfData = renderProfitFactor();

  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
      {/* 1. Net P&L */}
      <div className="bg-bg-surface border border-border-subtle p-3.5 rounded-lg flex flex-col justify-between">
        <div>
          <span className="text-[11px] font-medium text-text-muted uppercase tracking-[0.06em] block mb-1">
            Net P&L
          </span>
          <span
            className={`text-xl sm:text-2xl font-bold font-mono tabular-nums tracking-tight ${
              isPnlPositive ? 'text-pnl-profit' : isPnlNegative ? 'text-pnl-loss' : 'text-text-primary'
            }`}
          >
            {formatNetPnl()}
          </span>
        </div>
        <span className="text-[10px] text-text-muted font-mono mt-1 block">
          {initialBalance > 0
            ? `${isPnlPositive ? '+' : ''}${stats.pnlPercentage.toFixed(2)}% on capital`
            : stats.totalTrades === 0
            ? 'No executions'
            : 'Net realized P&L'}
        </span>
      </div>

      {/* 2. Win Rate */}
      <div className="bg-bg-surface border border-border-subtle p-3.5 rounded-lg flex flex-col justify-between">
        <div>
          <span className="text-[11px] font-medium text-text-muted uppercase tracking-[0.06em] block mb-1">
            Win Rate
          </span>
          <span className="text-xl sm:text-2xl font-bold font-mono text-text-primary tabular-nums tracking-tight">
            {stats.totalTrades > 0 ? stats.winRate.toFixed(1) : '0.0'}%
          </span>
        </div>
        <span className="text-[10px] text-text-muted font-mono mt-1 block">
          {stats.winningTrades}W · {stats.losingTrades}L
        </span>
      </div>

      {/* 3. Profit Factor */}
      <div className="bg-bg-surface border border-border-subtle p-3.5 rounded-lg flex flex-col justify-between">
        <div>
          <span className="text-[11px] font-medium text-text-muted uppercase tracking-[0.06em] block mb-1">
            Profit Factor
          </span>
          <span className={`text-xl sm:text-2xl font-bold font-mono tabular-nums tracking-tight ${pfData.color}`}>
            {pfData.value}
          </span>
        </div>
        <span className="text-[10px] text-text-muted font-mono mt-1 block">
          {pfData.note}
        </span>
      </div>

      {/* 4. Max Drawdown */}
      <div className="bg-bg-surface border border-border-subtle p-3.5 rounded-lg flex flex-col justify-between">
        <div>
          <span className="text-[11px] font-medium text-text-muted uppercase tracking-[0.06em] block mb-1">
            Max Drawdown
          </span>
          <span className="text-xl sm:text-2xl font-bold font-mono tabular-nums tracking-tight text-text-primary">
            {stats.maxDrawdown.toFixed(2)}%
          </span>
        </div>
        <span className="text-[10px] text-text-muted font-mono mt-1 block">
          Peak-to-trough decline
        </span>
      </div>

      {/* 5. Total Trades */}
      <div className="bg-bg-surface border border-border-subtle p-3.5 rounded-lg flex flex-col justify-between">
        <div>
          <span className="text-[11px] font-medium text-text-muted uppercase tracking-[0.06em] block mb-1">
            Total Trades
          </span>
          <span className="text-xl sm:text-2xl font-bold font-mono text-text-primary tabular-nums tracking-tight">
            {stats.totalTrades}
          </span>
        </div>
        <span className="text-[10px] text-text-muted font-mono mt-1 block">
          {stats.totalTrades === 1 ? '1 closed trade' : `${stats.totalTrades} closed trades`}
        </span>
      </div>
    </div>
  );
};
