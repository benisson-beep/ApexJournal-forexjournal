'use client';

import React, { useMemo, useState } from 'react';
import { parseMetaTraderCsv } from '../../lib/statement-parser';
import { parseEquityEdgePaste } from '../../lib/parsers/equityEdgePaste';
import { Trade, TradingAccount } from '../../types/trade';
import { AlertCircle, Check, Upload, X } from 'lucide-react';

interface ImportStatementModalProps {
  isOpen: boolean;
  accountId: string;
  accounts: TradingAccount[];
  existingTrades: Trade[];
  onClose: () => void;
  onImportTrades: (trades: Trade[]) => void;
}

export const ImportStatementModal: React.FC<ImportStatementModalProps> = ({
  isOpen,
  accountId,
  accounts,
  existingTrades,
  onClose,
  onImportTrades,
}) => {
  const [csvText, setCsvText] = useState('');
  const [previewTrades, setPreviewTrades] = useState<Trade[]>([]);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [selectedAccountId, setSelectedAccountId] = useState(() =>
    accounts.some((account) => account.id === accountId)
      ? accountId
      : accounts[0]?.id || ''
  );
  const [activeTab, setActiveTab] = useState<'csv' | 'paste'>('csv');
  const [equityEdgeText, setEquityEdgeText] = useState('');

  const parsedEquityEdge = useMemo(
    () => parseEquityEdgePaste(equityEdgeText, selectedAccountId),
    [equityEdgeText, selectedAccountId]
  );
  const { uniqueEquityEdgeTrades, duplicateCount } = useMemo(() => {
    const seenTickets = new Set(
      existingTrades
        .filter((trade) => trade.accountId === selectedAccountId)
        .map((trade) => trade.ticket)
    );
    const uniqueTrades: Trade[] = [];
    let duplicates = 0;
    parsedEquityEdge.trades.forEach((trade) => {
      if (seenTickets.has(trade.ticket)) {
        duplicates += 1;
        return;
      }
      seenTickets.add(trade.ticket);
      uniqueTrades.push(trade);
    });
    return { uniqueEquityEdgeTrades: uniqueTrades, duplicateCount: duplicates };
  }, [existingTrades, parsedEquityEdge.trades, selectedAccountId]);

  if (!isOpen) return null;

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const content = event.target?.result as string;
      setCsvText(content);
      parseContent(content, selectedAccountId);
    };
    reader.readAsText(file);
  };

  const parseContent = (content: string, targetAccountId: string) => {
    try {
      const parsed = parseMetaTraderCsv(content, targetAccountId);
      if (parsed.length === 0) {
        setErrorMessage('No valid closed trade rows found. Ensure file is an MT4/MT5 statement report.');
        setPreviewTrades([]);
      } else {
        setErrorMessage(null);
        setPreviewTrades(parsed);
      }
    } catch {
      setErrorMessage('Failed to parse statement file.');
      setPreviewTrades([]);
    }
  };

  const handleConfirmImport = () => {
    if (previewTrades.length > 0) {
      onImportTrades(previewTrades);
      onClose();
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-150">
      <div className="bg-[#18181E] border border-white/[0.08] rounded-lg w-full max-w-5xl max-h-[90vh] overflow-y-auto">
        {/* Header */}
        <div className="sticky top-0 z-10 p-4 px-6 border-b border-white/[0.06] flex items-center justify-between bg-[#131317]">
          <div className="flex items-center gap-2">
            <Upload className="w-4 h-4 text-zinc-400" strokeWidth={1.5} />
            <h3 className="font-semibold text-zinc-100 text-sm tracking-tight font-heading">
              Import Trading History
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close import dialog"
            className="text-zinc-400 hover:text-zinc-200 p-1.5 rounded-md hover:bg-white/5 cursor-pointer"
          >
            <X className="w-4 h-4" strokeWidth={1.5} />
          </button>
        </div>

        {/* Content */}
        <div className="p-6 space-y-4">
          {!selectedAccountId && (
            <div className="bg-amber-500/10 border border-amber-500/25 rounded-md p-3 flex items-start gap-2.5 text-xs text-amber-300">
              <AlertCircle className="w-4 h-4 shrink-0 text-amber-400 mt-0.5" />
              <span>
                No trading account is available. Configure an account in the Accounts tab before importing trades.
              </span>
            </div>
          )}

          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="flex gap-1 border-b border-white/[0.06]" role="tablist" aria-label="Import source">
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'csv'}
                onClick={() => setActiveTab('csv')}
                className={`px-3 py-2 text-xs font-medium border-b-2 transition-colors ${
                  activeTab === 'csv'
                    ? 'border-blue-500 text-blue-300'
                    : 'border-transparent text-zinc-400 hover:text-zinc-200'
                }`}
              >
                CSV / HTML Upload
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'paste'}
                onClick={() => setActiveTab('paste')}
                className={`px-3 py-2 text-xs font-medium border-b-2 transition-colors ${
                  activeTab === 'paste'
                    ? 'border-blue-500 text-blue-300'
                    : 'border-transparent text-zinc-400 hover:text-zinc-200'
                }`}
              >
                Paste History (Equity Edge)
              </button>
            </div>
            <label className="flex items-center gap-2 text-[11px] font-medium text-zinc-400">
              Account
              <select
                value={selectedAccountId}
                onChange={(event) => {
                  setSelectedAccountId(event.target.value);
                  if (csvText.trim()) parseContent(csvText, event.target.value);
                }}
                className="max-w-[260px] bg-[#0D0D0F] border border-white/[0.08] rounded-md px-2.5 py-1.5 text-xs text-zinc-200 outline-none focus:border-blue-500/50"
              >
                <option value="">Select an account</option>
                {accounts.map((account) => (
                  <option key={account.id} value={account.id}>{account.name}</option>
                ))}
              </select>
            </label>
          </div>

          {activeTab === 'csv' ? (
            <>
              <p className="text-xs text-zinc-400 leading-relaxed">
                In MT4/MT5, right-click on <strong>Account History</strong> → select <strong>Report</strong> or <strong>Save as Detailed Report</strong>, then upload the file below or paste its content.
              </p>
              <label className="border border-dashed border-white/[0.12] hover:border-blue-500/40 bg-[#131317] rounded-md p-6 flex flex-col items-center justify-center cursor-pointer transition-colors group">
                <Upload className="w-6 h-6 text-zinc-400 group-hover:text-blue-400 mb-2 transition-colors" strokeWidth={1.5} />
                <span className="text-xs font-medium text-zinc-200">
                  Click to select statement file (.csv, .txt, .htm)
                </span>
                <span className="text-[11px] text-zinc-500 mt-1">Automatic column detection</span>
                <input
                  type="file"
                  accept=".csv,.txt,.htm,.html"
                  onChange={handleFileUpload}
                  className="hidden"
                />
              </label>
              <div>
                <label className="block text-[11px] font-medium text-zinc-400 uppercase tracking-wider mb-1">
                  Or Paste Statement Raw Data
                </label>
                <textarea
                  rows={4}
                  value={csvText}
                  onChange={(e) => {
                    setCsvText(e.target.value);
                    parseContent(e.target.value, selectedAccountId);
                  }}
                  placeholder="Paste comma-delimited or tab-separated MT4/MT5 report rows here..."
                  className="w-full bg-[#0D0D0F] border border-white/[0.08] rounded-md p-2.5 text-xs font-mono text-zinc-200 outline-none focus:border-blue-500/50 resize-none placeholder-zinc-500"
                />
              </div>
              {errorMessage && (
                <div className="flex items-center gap-2 p-3 rounded-md bg-rose-500/10 border border-rose-500/20 text-rose-300 text-xs">
                  <AlertCircle className="w-4 h-4 shrink-0" strokeWidth={1.5} />
                  <span>{errorMessage}</span>
                </div>
              )}
              {previewTrades.length > 0 && (
                <div className="p-3 rounded-md bg-emerald-500/10 border border-emerald-500/20 text-emerald-300 text-xs flex items-center justify-between font-mono tabular-nums">
                  <span className="flex items-center gap-2">
                    <Check className="w-4 h-4" strokeWidth={1.5} />
                    Detected {previewTrades.length} closed trades ready for import!
                  </span>
                  <span className="text-zinc-300">
                    P&amp;L: ${previewTrades.reduce((acc, t) => acc + t.netPnl, 0).toFixed(2)}
                  </span>
                </div>
              )}
              <div className="pt-2 flex items-center justify-end gap-3 border-t border-white/[0.06]">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 text-xs font-medium text-zinc-400 hover:text-zinc-200 rounded-md hover:bg-white/[0.04] transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleConfirmImport}
                  disabled={previewTrades.length === 0 || !selectedAccountId}
                  className="px-5 py-2 text-xs font-medium bg-blue-600 hover:bg-blue-500 active:bg-blue-700 text-white rounded-md transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                >
                  Import {previewTrades.length > 0 ? `${previewTrades.length} Trades` : ''}
                </button>
              </div>
            </>
          ) : (
            <>
              <p className="text-xs text-zinc-400 leading-relaxed">
                Copy rows from Equity Edge → Historique des Transactions and paste here. English and French headers are supported.
              </p>
              <textarea
                rows={7}
                value={equityEdgeText}
                onChange={(event) => setEquityEdgeText(event.target.value)}
                placeholder="Copy rows from Equity Edge → Historique des Transactions and paste here..."
                className="w-full bg-[#0D0D0F] border border-white/[0.08] rounded-md p-3 text-xs font-mono text-zinc-200 outline-none focus:border-blue-500/50 resize-y placeholder-zinc-500"
              />
              <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-md bg-emerald-500/10 border border-emerald-500/20 text-emerald-300 text-xs font-mono tabular-nums">
                <span className="flex items-center gap-2">
                  <Check className="w-4 h-4 shrink-0" strokeWidth={1.5} />
                  {uniqueEquityEdgeTrades.length} trades ready ({duplicateCount} duplicates skipped)
                </span>
                <span className="text-zinc-300">
                  Net P&amp;L: ${uniqueEquityEdgeTrades.reduce((sum, trade) => sum + trade.netPnl, 0).toFixed(2)}
                </span>
              </div>
              {parsedEquityEdge.errors.length > 0 && (
                <div className="max-h-24 overflow-y-auto rounded-md bg-rose-500/10 border border-rose-500/20 p-3 text-xs text-rose-300">
                  <p className="font-medium">Some rows could not be parsed:</p>
                  <ul className="mt-1 list-disc pl-4 space-y-0.5">
                    {parsedEquityEdge.errors.map((error, index) => <li key={`${error}-${index}`}>{error}</li>)}
                  </ul>
                </div>
              )}
              {uniqueEquityEdgeTrades.length > 0 && (
                <div className="max-h-72 overflow-auto border border-white/[0.08] rounded-md">
                  <table className="w-full min-w-[850px] text-left text-xs">
                    <thead className="sticky top-0 bg-[#131317] text-[10px] uppercase tracking-wider text-zinc-400">
                      <tr>
                        <th className="px-3 py-2">Symbol</th>
                        <th className="px-3 py-2">Side</th>
                        <th className="px-3 py-2 text-right">Lot</th>
                        <th className="px-3 py-2">Open</th>
                        <th className="px-3 py-2">Close</th>
                        <th className="px-3 py-2 text-right">Net P&amp;L</th>
                        <th className="px-3 py-2 text-right">Commission</th>
                        <th className="px-3 py-2 text-right">Swap</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.05] text-zinc-300">
                      {uniqueEquityEdgeTrades.map((trade) => (
                        <tr key={trade.id}>
                          <td className="px-3 py-2 font-semibold text-white">{trade.symbol}</td>
                          <td className={trade.direction === 'BUY' ? 'px-3 py-2 text-emerald-300' : 'px-3 py-2 text-rose-300'}>
                            {trade.direction === 'BUY' ? 'Long' : 'Short'}
                          </td>
                          <td className="px-3 py-2 text-right font-mono">{trade.lotSize}</td>
                          <td className="px-3 py-2 whitespace-nowrap">{new Date(trade.openTime).toLocaleString()}</td>
                          <td className="px-3 py-2 whitespace-nowrap">{new Date(trade.closeTime).toLocaleString()}</td>
                          <td className="px-3 py-2 text-right font-mono">{trade.netPnl.toFixed(2)}</td>
                          <td className="px-3 py-2 text-right font-mono">{trade.commission.toFixed(2)}</td>
                          <td className="px-3 py-2 text-right font-mono">{trade.swap.toFixed(2)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <div className="pt-2 flex items-center justify-end gap-3 border-t border-white/[0.06]">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 text-xs font-medium text-zinc-400 hover:text-zinc-200 rounded-md hover:bg-white/[0.04] transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onImportTrades(uniqueEquityEdgeTrades);
                    onClose();
                  }}
                  disabled={uniqueEquityEdgeTrades.length === 0 || !selectedAccountId}
                  className="px-5 py-2 text-xs font-medium bg-blue-600 hover:bg-blue-500 active:bg-blue-700 text-white rounded-md transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                >
                  Import Trades
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
