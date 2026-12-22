'use client';

import React from 'react';
import { Trade } from '../../types/trade';
import {
  calculateMistakeAnalytics,
  calculateSetupAnalytics,
  calculateSessionAnalytics,
} from '../../lib/analytics-math';
import { AiTradeReview } from './AiTradeReview';

interface PsychologyAnalyticsProps {
  trades: Trade[];
  scopeLabel?: 'All Active Accounts' | 'Selected Account';
}

export const PsychologyAnalytics: React.FC<PsychologyAnalyticsProps> = ({
  trades,
  scopeLabel = 'All Active Accounts',
}) => {
  const { mistakes, totalMistakeLoss, cleanPnl } = calculateMistakeAnalytics(trades);
  const setups = calculateSetupAnalytics(trades);
  const sessions = calculateSessionAnalytics(trades);

  const currentNetPnl = trades.reduce((sum, t) => sum + t.netPnl, 0);

  return (
    <div className="space-y-6">
      <AiTradeReview trades={trades} scopeLabel={scopeLabel} />

      {/* 1. Cost of Mistakes Hero Banner */}
      <div className="bg-bg-surface border border-border-subtle rounded-lg p-5 relative overflow-hidden">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-[11px] font-heading font-medium text-text-muted uppercase tracking-[0.06em]">
                Behavioral Discipline & Mistake Analysis
              </h3>
              <span className="text-[10px] uppercase font-mono font-medium text-rose-300 bg-rose-500/10 border border-rose-500/20 px-1.5 py-0.5 rounded-md">
                Mistake Capital Loss
              </span>
            </div>
            <p className="text-xs text-text-secondary mt-1 max-w-xl leading-relaxed">
              By eliminating emotional executions, your Net P&L would elevate from{' '}
              <strong className="text-text-primary font-mono">${currentNetPnl.toLocaleString('en-US', { minimumFractionDigits: 2 })}</strong> to{' '}
              <strong className="text-emerald-400 font-mono">${cleanPnl.toLocaleString('en-US', { minimumFractionDigits: 2 })}</strong>.
            </p>
          </div>

          <div className="bg-bg-elevated border border-border-subtle rounded-md p-3 px-4 text-right shrink-0">
            <span className="text-[11px] font-medium text-text-muted uppercase tracking-[0.06em] block">
              Surrendered to Mistakes
            </span>
            <span className="text-xl font-bold font-mono text-rose-400 tracking-tight tabular-nums">
              -${totalMistakeLoss.toLocaleString('en-US', { minimumFractionDigits: 2 })}
            </span>
          </div>
        </div>

        {/* Mistakes Table */}
        <div className="mt-5 border-t border-border-subtle pt-4">
          <span className="text-[11px] font-medium text-text-muted uppercase tracking-[0.06em] block mb-3">
            Mistake Impact Breakdown
          </span>
          {mistakes.length === 0 ? (
            <div className="text-xs text-text-secondary bg-bg-elevated border border-border-subtle p-3 rounded-md">
              <span>Zero emotional mistakes logged. Discipline rules respected.</span>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {mistakes.map((m) => (
                <div
                  key={m.name}
                  className="bg-bg-elevated border border-border-subtle rounded-md p-3 flex items-center justify-between"
                >
                  <div>
                    <span className="text-xs font-medium text-rose-300">#{m.name}</span>
                    <span className="text-[11px] text-text-muted font-mono block mt-0.5">
                      {m.tradeCount} {m.tradeCount === 1 ? 'trade' : 'trades'} · {m.winRate}% WR
                    </span>
                  </div>
                  <div className="text-right">
                    <span className="text-sm font-bold font-mono text-rose-400 tabular-nums">
                      -${m.totalLost.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* 2. Setup Playbook Edge Matrix */}
      <div className="bg-bg-surface border border-border-subtle rounded-lg overflow-hidden">
        <div className="p-3.5 px-4 border-b border-border-subtle flex items-center justify-between bg-bg-elevated">
          <div>
            <h3 className="text-[11px] font-heading font-medium text-text-muted uppercase tracking-[0.06em]">
              Setup Playbook Statistical Edge
            </h3>
          </div>
          <span className="text-xs text-text-muted font-mono">
            {setups.length} active setups tracked
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-border-subtle bg-bg-elevated text-[11px] font-medium text-text-secondary uppercase tracking-[0.06em]">
                <th className="py-2.5 px-4">Setup Name</th>
                <th className="py-2.5 px-3 text-right">Trades</th>
                <th className="py-2.5 px-3 text-right">Win Rate %</th>
                <th className="py-2.5 px-3 text-right">Profit Factor</th>
                <th className="py-2.5 px-3 text-right">Avg R:R</th>
                <th className="py-2.5 px-4 text-right">Net Generated P&L</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-subtle">
              {setups.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-xs text-text-muted">
                    No setup models recorded yet. Tag your trades with setups (e.g. FVG, Liquidity Sweep) to track your edge.
                  </td>
                </tr>
              ) : (
                setups.map((setup) => (
                  <tr key={setup.name} className="hover:bg-bg-elevated transition-colors">
                    <td className="py-2.5 px-4 font-medium text-text-primary">
                      {setup.name}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-text-secondary">
                      {setup.tradeCount}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-text-primary">
                      {setup.winRate}%
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-text-secondary">
                      {setup.profitFactor >= 99 ? '∞' : setup.profitFactor}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-text-secondary font-medium">
                      +{setup.avgRMultiple}R
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums font-bold">
                      <span
                        className={
                          setup.netPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'
                        }
                      >
                        {setup.netPnl >= 0 ? '+' : ''}${setup.netPnl.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* 3. Session Edge Comparison Grid */}
      <div>
        <div className="mb-2.5">
          <h3 className="text-[11px] font-heading font-medium text-text-muted uppercase tracking-[0.06em]">
            Session Performance Breakdown
          </h3>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {sessions.map((sess) => {
            const isProfit = sess.netPnl > 0;
            return (
              <div
                key={sess.session}
                className="bg-bg-surface border border-border-subtle rounded-lg p-3.5 flex flex-col justify-between space-y-3"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-text-primary">{sess.session} Session</span>
                  <span className="text-[10px] text-text-muted font-mono">
                    {sess.tradeCount} trades
                  </span>
                </div>

                <div>
                  <span
                    className={`text-lg font-bold font-mono tabular-nums tracking-tight block ${
                      isProfit ? 'text-emerald-400' : sess.netPnl < 0 ? 'text-rose-400' : 'text-text-secondary'
                    }`}
                  >
                    {isProfit ? '+' : ''}${sess.netPnl.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                  </span>
                  <div className="flex items-center gap-2 mt-1 text-[11px] text-text-secondary font-mono">
                    <span>Win Rate: <strong className="text-text-primary">{sess.winRate}%</strong></span>
                    <span>·</span>
                    <span>PF: <strong className="text-text-primary">{sess.profitFactor >= 99 ? '∞' : sess.profitFactor}</strong></span>
                  </div>
                </div>

                <div className="w-full bg-bg-elevated h-1 rounded-full overflow-hidden">
                  <div
                    className="bg-accent h-full transition-all duration-300"
                    style={{ width: `${sess.winRate}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
