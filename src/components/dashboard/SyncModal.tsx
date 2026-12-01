'use client';

import React, { useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Download,
  Play,
  RefreshCw,
  X,
  Zap,
} from 'lucide-react';
import { Trade, TradingAccount } from '../../types/trade';
import { useAuth } from '../../context/AuthContext';
import { rotateAccountSyncKeyInSupabase } from '../../lib/supabase';

interface SyncModalProps {
  isOpen: boolean;
  onClose: () => void;
  onTradeSynced: (trade: Trade) => void;
  selectedAccount: TradingAccount | null;
  onKeyRotated?: (accountId: string, newKey: string) => void;
  onToggleSync?: (accountId: string, enabled: boolean) => Promise<void> | void;
}

export const SyncModal: React.FC<SyncModalProps> = ({
  isOpen,
  onClose,
  onTradeSynced,
  selectedAccount,
  onKeyRotated,
  onToggleSync,
}) => {
  const { user } = useAuth();
  const [copiedField, setCopiedField] = useState<'key' | 'url' | 'accountId' | null>(null);
  const [isRotating, setIsRotating] = useState(false);
  const [confirmRotate, setConfirmRotate] = useState(false);
  const [isTogglingSync, setIsTogglingSync] = useState(false);
  const [rotateStatus, setRotateStatus] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [isSimulating, setIsSimulating] = useState(false);
  const [simulatedMessage, setSimulatedMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  if (!isOpen) return null;

  const apiKey = selectedAccount?.syncApiKey || '';
  const accountId = selectedAccount?.id || '';
  const isSyncEnabled = Boolean(selectedAccount?.syncEnabled);
  const webhookUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/api/sync/trade`
      : 'http://localhost:3000/api/sync/trade';

  const handleClose = () => {
    setConfirmRotate(false);
    setRotateStatus(null);
    setSimulatedMessage(null);
    onClose();
  };

  const copyToClipboard = (text: string, field: 'key' | 'url' | 'accountId') => {
    if (!text) return;
    navigator.clipboard.writeText(text);
    setCopiedField(field);
    setTimeout(() => setCopiedField((prev) => (prev === field ? null : prev)), 2000);
  };

  const handleRotateKey = async () => {
    if (!selectedAccount || !user?.id) return;
    setIsRotating(true);
    setRotateStatus(null);

    try {
      const newKey = await rotateAccountSyncKeyInSupabase(selectedAccount.id, user.id);
      if (newKey) {
        onKeyRotated?.(selectedAccount.id, newKey);
        setConfirmRotate(false);
        setRotateStatus({
          type: 'success',
          text: 'Sync API key rotated. Update your MT4/MT5 EA inputs with the new key.',
        });
      } else {
        setRotateStatus({
          type: 'error',
          text: 'Failed to rotate API key. Ensure the Sprint 2 SQL migration has been applied in Supabase.',
        });
      }
    } catch (err) {
      console.error('Failed to rotate sync API key:', err);
      setRotateStatus({
        type: 'error',
        text: 'Unexpected error while rotating API key.',
      });
    } finally {
      setIsRotating(false);
    }
  };

  const handleToggleSync = async () => {
    if (!selectedAccount || !onToggleSync) return;
    setIsTogglingSync(true);
    setSimulatedMessage(null);
    try {
      await onToggleSync(selectedAccount.id, !isSyncEnabled);
    } finally {
      setIsTogglingSync(false);
    }
  };

  const handleSimulateTrade = async () => {
    if (!selectedAccount || !apiKey) return;
    setIsSimulating(true);
    setSimulatedMessage(null);

    const randomTicket = Math.floor(70000000 + Math.random() * 20000000);
    const mockTrades = [
      { symbol: 'EURUSD', type: 'BUY', lots: 3.0, open: 1.08620, close: 1.09140, sl: 1.08420, tp: 1.09300, profit: 1560.00, comment: 'London Breakout' },
      { symbol: 'XAUUSD', type: 'SELL', lots: 2.0, open: 2520.50, close: 2505.00, sl: 2528.00, tp: 2495.00, profit: 3100.00, comment: 'NY Liquidity Sweep' },
      { symbol: 'GBPJPY', type: 'BUY', lots: 2.5, open: 191.200, close: 191.950, sl: 190.800, tp: 192.500, profit: 1225.00, comment: 'Tokyo Range Retest' },
      { symbol: 'NAS100', type: 'SELL', lots: 4.0, open: 19850.0, close: 19770.0, sl: 19890.0, tp: 19700.0, profit: 1600.00, comment: 'Silver Bullet' },
    ];

    const pick = mockTrades[Math.floor(Math.random() * mockTrades.length)];

    try {
      const res = await fetch('/api/sync/trade', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': apiKey,
        },
        body: JSON.stringify({
          ticket: randomTicket,
          account_id: selectedAccount.id,
          symbol: pick.symbol,
          type: pick.type,
          lots: pick.lots,
          open_price: pick.open,
          close_price: pick.close,
          sl: pick.sl,
          tp: pick.tp,
          commission: -15.00,
          swap: 0,
          profit: pick.profit,
          comment: pick.comment,
        }),
      });

      const data = await res.json();
      if (res.ok && data.success && data.trade) {
        onTradeSynced(data.trade);
        setSimulatedMessage({
          type: 'success',
          text: `✓ Synced to Supabase: Ticket #${randomTicket} (${pick.symbol} +$${pick.profit.toFixed(2)})`,
        });
      } else {
        setSimulatedMessage({
          type: 'error',
          text: data?.error || `Webhook returned HTTP ${res.status}.`,
        });
      }
    } catch (err) {
      console.error('Webhook test error:', err);
      setSimulatedMessage({
        type: 'error',
        text: 'Network error validating webhook payload.',
      });
    } finally {
      setIsSimulating(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-150">
      <div className="bg-[#18181E] border border-white/[0.08] rounded-lg w-full max-w-2xl overflow-hidden">
        {/* Modal Header */}
        <div className="p-4 px-6 border-b border-white/[0.06] flex items-center justify-between bg-[#131317]">
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 rounded-md bg-white/[0.05] border border-white/[0.08] flex items-center justify-center text-zinc-300">
              <Zap className="w-4 h-4" strokeWidth={1.5} />
            </div>
            <div>
              <h3 className="font-semibold text-zinc-100 text-sm tracking-tight font-heading">
                MetaTrader 4 / 5 Real-Time Auto-Sync
              </h3>
              <p className="text-[11px] text-zinc-400">
                {selectedAccount
                  ? `${selectedAccount.name}${selectedAccount.accountNumber ? ` (#${selectedAccount.accountNumber})` : ''}`
                  : 'Stream trades directly from your MT4/MT5 desktop terminal'}
              </p>
            </div>
          </div>
          <button
            onClick={handleClose}
            className="text-zinc-400 hover:text-zinc-200 p-1.5 rounded-md hover:bg-white/5 cursor-pointer"
          >
            <X className="w-4 h-4" strokeWidth={1.5} />
          </button>
        </div>

        {/* Modal Content */}
        <div className="p-6 space-y-5 max-h-[80vh] overflow-y-auto">
          {!selectedAccount ? (
            <div className="bg-[#131317] border border-amber-500/25 rounded-md p-4 flex items-start gap-3 text-xs text-amber-200">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold">No Trading Account Selected</p>
                <p className="text-zinc-400 mt-1">
                  Create or select a trading account in the Accounts tab to view its sync API key and test the webhook pipeline.
                </p>
              </div>
            </div>
          ) : (
            <>
              {/* Credentials Card */}
              <div className="bg-[#131317] border border-white/[0.06] rounded-md p-4 space-y-3.5">
                {/* Auto-Sync Status Toggle */}
                {onToggleSync && (
                  <div className="flex items-center justify-between pb-3 border-b border-white/[0.06]">
                    <div>
                      <span className="text-xs font-medium text-zinc-200 block">
                        Webhook Ingestion Status
                      </span>
                      <span className="text-[11px] text-zinc-400">
                        {isSyncEnabled
                          ? 'Active — incoming MT4/MT5 trades are persisted to this account'
                          : 'Disabled — enable to allow webhook ingestion for this account'}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={handleToggleSync}
                      disabled={isTogglingSync}
                      className={`px-3 py-1.5 rounded-md text-xs font-medium border transition-colors cursor-pointer disabled:opacity-50 ${
                        isSyncEnabled
                          ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30 hover:bg-emerald-500/25'
                          : 'bg-white/[0.05] text-zinc-300 border-white/[0.1] hover:bg-white/[0.1]'
                      }`}
                    >
                      {isTogglingSync ? 'Updating...' : isSyncEnabled ? 'Enabled' : 'Enable Sync'}
                    </button>
                  </div>
                )}

                {/* Per-Account Secret API Key */}
                <div>
                  <label className="block text-[10px] font-medium text-zinc-400 uppercase tracking-wider mb-1">
                    Account Secret API Key
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      readOnly
                      value={apiKey}
                      placeholder="No sync key generated yet — click Rotate Key"
                      className="w-full bg-[#0D0D0F] border border-white/[0.08] rounded-md px-3 py-1.5 text-xs font-mono text-zinc-300 placeholder:text-zinc-500 outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => copyToClipboard(apiKey, 'key')}
                      disabled={!apiKey}
                      className="bg-white/[0.05] hover:bg-white/[0.09] border border-white/[0.08] text-zinc-200 p-2 rounded-md text-xs transition-colors flex items-center gap-1 shrink-0 font-medium cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      {copiedField === 'key' ? (
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                      ) : (
                        <Copy className="w-3.5 h-3.5 text-zinc-400" />
                      )}
                      <span>{copiedField === 'key' ? 'Copied' : 'Copy'}</span>
                    </button>

                    {!confirmRotate ? (
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmRotate(true);
                          setRotateStatus(null);
                        }}
                        disabled={isRotating || !user?.id}
                        className="bg-white/[0.05] hover:bg-amber-500/15 border border-white/[0.08] hover:border-amber-500/30 text-zinc-200 hover:text-amber-300 p-2 rounded-md text-xs transition-colors flex items-center gap-1 shrink-0 font-medium cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                        title="Generate a new API key and invalidate the current key"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${isRotating ? 'animate-spin' : ''}`} />
                        <span>Rotate Key</span>
                      </button>
                    ) : (
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={handleRotateKey}
                          disabled={isRotating}
                          className="bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-200 px-2.5 py-2 rounded-md text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
                        >
                          {isRotating ? 'Rotating...' : 'Confirm'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmRotate(false)}
                          disabled={isRotating}
                          className="bg-white/[0.05] hover:bg-white/[0.09] border border-white/[0.08] text-zinc-300 px-2.5 py-2 rounded-md text-xs transition-colors cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    )}
                  </div>

                  {confirmRotate && (
                    <p className="text-[11px] text-amber-300/90 mt-1.5">
                      Rotating immediately invalidates the current key. Any running MT4/MT5 EA must be updated with the new key.
                    </p>
                  )}

                  {rotateStatus && (
                    <p
                      className={`text-[11px] mt-1.5 ${
                        rotateStatus.type === 'success' ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {rotateStatus.text}
                    </p>
                  )}
                </div>

                {/* Account Identifier (for EA InpAccountId) */}
                <div>
                  <label className="block text-[10px] font-medium text-zinc-400 uppercase tracking-wider mb-1">
                    Account ID (EA InpAccountId)
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      readOnly
                      value={accountId}
                      className="w-full bg-[#0D0D0F] border border-white/[0.08] rounded-md px-3 py-1.5 text-xs font-mono text-zinc-300 outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => copyToClipboard(accountId, 'accountId')}
                      disabled={!accountId}
                      className="bg-white/[0.05] hover:bg-white/[0.09] border border-white/[0.08] text-zinc-200 p-2 rounded-md text-xs transition-colors flex items-center gap-1 shrink-0 font-medium cursor-pointer disabled:opacity-40"
                    >
                      {copiedField === 'accountId' ? (
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                      ) : (
                        <Copy className="w-3.5 h-3.5 text-zinc-400" />
                      )}
                      <span>{copiedField === 'accountId' ? 'Copied' : 'Copy'}</span>
                    </button>
                  </div>
                </div>

                {/* Webhook Endpoint URL */}
                <div>
                  <label className="block text-[10px] font-medium text-zinc-400 uppercase tracking-wider mb-1">
                    Webhook Endpoint URL
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      readOnly
                      value={webhookUrl}
                      className="w-full bg-[#0D0D0F] border border-white/[0.08] rounded-md px-3 py-1.5 text-xs font-mono text-zinc-300 outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => copyToClipboard(webhookUrl, 'url')}
                      className="bg-white/[0.05] hover:bg-white/[0.09] border border-white/[0.08] text-zinc-200 p-2 rounded-md text-xs transition-colors flex items-center gap-1 shrink-0 font-medium cursor-pointer"
                    >
                      {copiedField === 'url' ? (
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                      ) : (
                        <Copy className="w-3.5 h-3.5 text-zinc-400" />
                      )}
                      <span>{copiedField === 'url' ? 'Copied' : 'Copy'}</span>
                    </button>
                  </div>
                </div>
              </div>
            </>
          )}

          {/* Download EA Files */}
          <div>
            <label className="block text-[11px] font-medium text-zinc-400 uppercase tracking-wider mb-2">
              Download Sync Expert Advisors (EAs)
            </label>
            <div className="grid grid-cols-2 gap-3">
              <a
                href="/downloads/ApexJournalSync.mq5"
                download="ApexJournalSync.mq5"
                className="flex items-center justify-between p-3 rounded-md bg-[#131317] border border-white/[0.07] hover:border-white/[0.15] transition-colors group cursor-pointer"
              >
                <div className="flex items-center gap-2.5">
                  <div className="w-7 h-7 rounded bg-blue-500/10 text-blue-400 flex items-center justify-center font-bold text-xs">
                    5
                  </div>
                  <div>
                    <span className="text-xs font-medium text-zinc-200 block group-hover:text-white transition-colors">
                      MetaTrader 5 EA
                    </span>
                    <span className="text-[10px] text-zinc-500 font-mono">ApexJournalSync.mq5</span>
                  </div>
                </div>
                <Download className="w-4 h-4 text-zinc-400 group-hover:text-zinc-200 transition-colors" strokeWidth={1.5} />
              </a>

              <a
                href="/downloads/ApexJournalSync.mq4"
                download="ApexJournalSync.mq4"
                className="flex items-center justify-between p-3 rounded-md bg-[#131317] border border-white/[0.07] hover:border-white/[0.15] transition-colors group cursor-pointer"
              >
                <div className="flex items-center gap-2.5">
                  <div className="w-7 h-7 rounded bg-blue-500/10 text-blue-400 flex items-center justify-center font-bold text-xs">
                    4
                  </div>
                  <div>
                    <span className="text-xs font-medium text-zinc-200 block group-hover:text-white transition-colors">
                      MetaTrader 4 EA
                    </span>
                    <span className="text-[10px] text-zinc-500 font-mono">ApexJournalSync.mq4</span>
                  </div>
                </div>
                <Download className="w-4 h-4 text-zinc-400 group-hover:text-zinc-200 transition-colors" strokeWidth={1.5} />
              </a>
            </div>
          </div>

          {/* Step-by-Step Instructions */}
          <div className="space-y-2">
            <span className="text-[11px] font-medium text-zinc-400 uppercase tracking-wider block font-heading">
              Terminal Setup Guide
            </span>
            <div className="text-xs text-zinc-300 space-y-2 bg-[#0D0D0F]/60 border border-white/[0.06] rounded-md p-3.5 leading-relaxed font-sans">
              <p className="flex items-start gap-2">
                <strong className="text-zinc-400 font-mono">1.</strong>
                <span>Open MT4/MT5 → <strong>File</strong> → <strong>Open Data Folder</strong> → drop the EA inside <code>MQL5/Experts</code> (or <code>MQL4/Experts</code>).</span>
              </p>
              <p className="flex items-start gap-2">
                <strong className="text-zinc-400 font-mono">2.</strong>
                <span>In MT4/MT5: Go to <strong>Tools → Options → Expert Advisors</strong>. Check <strong>&quot;Allow WebRequest for listed URL&quot;</strong> and add: <code className="text-zinc-300 bg-white/[0.05] px-1.5 py-0.5 rounded font-mono">{webhookUrl}</code></span>
              </p>
              <p className="flex items-start gap-2">
                <strong className="text-zinc-400 font-mono">3.</strong>
                <span>Drag the EA onto any chart, paste your <strong>API Key</strong> and <strong>Account ID</strong> in the Inputs tab, and click OK. Any closed trade will stream live into your journal!</span>
              </p>
            </div>
          </div>

          {/* Webhook Connection Test Section */}
          <div className="pt-2 border-t border-white/[0.06] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <span className="text-xs font-semibold text-zinc-200 block">Verify Webhook Endpoint</span>
              <span className="text-[11px] text-zinc-400">
                {!selectedAccount
                  ? 'Select an account to test webhook ingestion'
                  : !apiKey
                  ? 'Generate/rotate an API key above before testing'
                  : !isSyncEnabled
                  ? 'Enable Webhook Ingestion above to test live Supabase persistence'
                  : 'Dispatch a test trade payload through POST /api/sync/trade → Supabase'}
              </span>
            </div>

            <button
              type="button"
              onClick={handleSimulateTrade}
              disabled={isSimulating || !selectedAccount || !apiKey || !isSyncEnabled}
              className="flex items-center justify-center gap-2 bg-[#1b202c] hover:bg-[#222838] border border-white/10 hover:border-white/20 text-slate-200 px-3.5 py-2 rounded-md text-xs font-medium transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer shrink-0"
            >
              <Play className="w-3.5 h-3.5 fill-current text-blue-400" strokeWidth={1.5} />
              <span>{isSimulating ? 'Syncing...' : 'Send Test Payload'}</span>
            </button>
          </div>

          {simulatedMessage && (
            <div
              className={`p-2.5 rounded-md border text-xs font-mono text-center ${
                simulatedMessage.type === 'success'
                  ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-300'
                  : 'bg-rose-500/10 border-rose-500/25 text-rose-300'
              }`}
            >
              {simulatedMessage.text}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
