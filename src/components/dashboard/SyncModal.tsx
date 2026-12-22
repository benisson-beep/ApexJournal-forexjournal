'use client';

import React, { useState } from 'react';
import {
  AlertTriangle,
  Check,
  Cloud,
  Copy,
  Download,
  Play,
  RefreshCw,
  X,
  Zap,
} from 'lucide-react';
import { Trade, TradingAccount } from '../../types/trade';
import { useAuth } from '../../context/AuthContext';
import {
  isMetaApiEnabled,
  rotateAccountSyncKeyInSupabase,
  supabase,
} from '../../lib/supabase';

interface SyncModalProps {
  isOpen: boolean;
  onClose: () => void;
  onTradeSynced: (trade: Trade) => void;
  selectedAccount: TradingAccount | null;
  onKeyRotated?: (accountId: string, newKey: string) => void;
  onToggleSync?: (accountId: string, enabled: boolean) => Promise<void> | void;
  onCloudSyncComplete?: () => Promise<void> | void;
}

type CloudSyncStatus = { type: 'success' | 'error'; text: string };

async function callMetaApi(
  path: string,
  method: 'POST' | 'DELETE',
  body: Record<string, unknown>
): Promise<Record<string, unknown>> {
  const { data, error } = await supabase.auth.getSession();
  const accessToken = data.session?.access_token;
  if (error || !accessToken) {
    throw new Error('Your session could not be verified. Please sign in again.');
  }

  const response = await fetch(path, {
    method,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });
  const result: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const message =
      typeof result === 'object' &&
      result !== null &&
      'error' in result &&
      typeof result.error === 'string'
        ? result.error
        : `MetaApi request failed with HTTP ${response.status}.`;
    throw new Error(message);
  }

  return typeof result === 'object' && result !== null
    ? (result as Record<string, unknown>)
    : {};
}

export const SyncModal: React.FC<SyncModalProps> = ({
  isOpen,
  onClose,
  onTradeSynced,
  selectedAccount,
  onKeyRotated,
  onToggleSync,
  onCloudSyncComplete,
}) => {
  const { user } = useAuth();
  const metaApiEnabled = isMetaApiEnabled();
  const [copiedField, setCopiedField] = useState<'key' | 'url' | 'accountId' | null>(null);
  const [isRotating, setIsRotating] = useState(false);
  const [confirmRotate, setConfirmRotate] = useState(false);
  const [isTogglingSync, setIsTogglingSync] = useState(false);
  const [rotateStatus, setRotateStatus] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [isSimulating, setIsSimulating] = useState(false);
  const [simulatedMessage, setSimulatedMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [activeSyncTab, setActiveSyncTab] = useState<'desktop' | 'cloud'>('desktop');
  const [cloudPlatform, setCloudPlatform] = useState<'mt5' | 'mt4'>('mt5');
  const [cloudLookbackDays, setCloudLookbackDays] = useState('14');
  const [isCloudBusy, setIsCloudBusy] = useState(false);
  const [cloudStatus, setCloudStatus] = useState<CloudSyncStatus | null>(null);

  if (!isOpen) return null;

  const apiKey = selectedAccount?.syncApiKey || '';
  const accountId = selectedAccount?.id || '';
  const isSyncEnabled = Boolean(selectedAccount?.syncEnabled);
  const isMetaApiConnected = Boolean(
    selectedAccount?.syncProvider === 'metaapi' && selectedAccount.metaapiAccountId
  );
  const webhookUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/api/sync/trade`
      : 'http://localhost:3000/api/sync/trade';

  const handleClose = () => {
    setConfirmRotate(false);
    setRotateStatus(null);
    setSimulatedMessage(null);
    setCloudStatus(null);
    setActiveSyncTab('desktop');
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

  const handleCloudConnect = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selectedAccount) return;
    const formData = new FormData(event.currentTarget);
    const login = String(formData.get('login') || '').trim();
    const password = String(formData.get('password') || '');
    const server = String(formData.get('server') || '').trim();
    setIsCloudBusy(true);
    setCloudStatus(null);

    try {
      const result = await callMetaApi('/api/metaapi/connect', 'POST', {
        accountId: selectedAccount.id,
        login,
        password,
        server,
        platform: cloudPlatform,
        lookbackDays: Number(cloudLookbackDays),
      });
      await onCloudSyncComplete?.();
      const syncedCount =
        typeof result.syncedCount === 'number' ? result.syncedCount : 0;
      setCloudStatus({
        type: 'success',
        text: `Cloud terminal connected and synced ${syncedCount} trades.`,
      });
    } catch (error) {
      setCloudStatus({
        type: 'error',
        text: error instanceof Error ? error.message : 'Unable to connect to MetaApi.',
      });
    } finally {
      setIsCloudBusy(false);
    }
  };

  const handleCloudSync = async () => {
    if (!selectedAccount) return;
    setIsCloudBusy(true);
    setCloudStatus(null);

    try {
      const result = await callMetaApi('/api/metaapi/sync', 'POST', {
        accountId: selectedAccount.id,
      });
      await onCloudSyncComplete?.();
      const syncedCount =
        typeof result.syncedCount === 'number' ? result.syncedCount : 0;
      setCloudStatus({
        type: 'success',
        text: `Sync complete: ${syncedCount} trades synced.`,
      });
    } catch (error) {
      setCloudStatus({
        type: 'error',
        text: error instanceof Error ? error.message : 'Unable to sync MetaApi trades.',
      });
    } finally {
      setIsCloudBusy(false);
    }
  };

  const handleCloudDisconnect = async () => {
    if (!selectedAccount) return;
    if (!window.confirm('Disconnect this trading account from MetaApi Cloud Sync?')) {
      return;
    }

    setIsCloudBusy(true);
    setCloudStatus(null);
    try {
      await callMetaApi('/api/metaapi/disconnect', 'DELETE', {
        accountId: selectedAccount.id,
      });
      await onCloudSyncComplete?.();
      setCloudStatus({ type: 'success', text: 'MetaApi Cloud Sync disconnected.' });
    } catch (error) {
      setCloudStatus({
        type: 'error',
        text: error instanceof Error ? error.message : 'Unable to disconnect MetaApi.',
      });
    } finally {
      setIsCloudBusy(false);
    }
  };

  const lastSyncedLabel = selectedAccount?.lastSyncedAt
    ? new Date(selectedAccount.lastSyncedAt).toLocaleString()
    : 'Never';
  const metaApiState = selectedAccount?.metaapiState || 'UNDEPLOYED';
  const stateBadgeClass =
    metaApiState === 'ERROR'
      ? 'bg-rose-500/10 text-rose-300 border-rose-500/25'
      : metaApiState === 'DEPLOYING' || metaApiState === 'SYNCING'
        ? 'bg-amber-500/10 text-amber-300 border-amber-500/25'
        : 'bg-emerald-500/10 text-emerald-300 border-emerald-500/25';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-150">
      <div className="bg-bg-elevated border border-border-subtle rounded-lg w-full max-w-2xl overflow-hidden">
        {/* Modal Header */}
        <div className="p-4 px-6 border-b border-border-subtle flex items-center justify-between bg-bg-surface">
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 rounded-md bg-bg-elevated border border-border-subtle flex items-center justify-center text-text-secondary">
              <Zap className="w-4 h-4" strokeWidth={1.5} />
            </div>
            <div>
              <h3 className="font-semibold text-text-primary text-sm tracking-tight font-heading">
                MetaTrader 4 / 5 Real-Time Auto-Sync
              </h3>
              <p className="text-[11px] text-text-secondary">
                {selectedAccount
                  ? `${selectedAccount.name}${selectedAccount.accountNumber ? ` (#${selectedAccount.accountNumber})` : ''}`
                  : 'Stream trades directly from your MT4/MT5 desktop terminal'}
              </p>
            </div>
          </div>
          <button
            onClick={handleClose}
            className="text-text-secondary hover:text-text-primary p-1.5 rounded-md hover:bg-bg-elevated cursor-pointer"
          >
            <X className="w-4 h-4" strokeWidth={1.5} />
          </button>
        </div>

        {/* Modal Content */}
        <div className="p-6 space-y-5 max-h-[80vh] overflow-y-auto">
          {metaApiEnabled && (
            <div
              role="tablist"
              aria-label="Synchronization method"
              className="flex border-b border-border-subtle"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeSyncTab === 'desktop'}
                onClick={() => setActiveSyncTab('desktop')}
                className={`px-4 py-2 text-xs font-medium border-b-2 transition-colors cursor-pointer ${
                  activeSyncTab === 'desktop'
                    ? 'text-text-primary border-border-strong'
                    : 'text-text-secondary border-transparent hover:text-text-primary'
                }`}
              >
                Desktop EA
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeSyncTab === 'cloud'}
                onClick={() => setActiveSyncTab('cloud')}
                className={`px-4 py-2 text-xs font-medium border-b-2 transition-colors cursor-pointer ${
                  activeSyncTab === 'cloud'
                    ? 'text-text-primary border-border-strong'
                    : 'text-text-secondary border-transparent hover:text-text-primary'
                }`}
              >
                Cloud Sync (Mobile)
              </button>
            </div>
          )}

          {(!metaApiEnabled || activeSyncTab === 'desktop') && (
            <>
          {!selectedAccount ? (
            <div className="bg-bg-surface border border-amber-500/25 rounded-md p-4 flex items-start gap-3 text-xs text-amber-200">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold">No Trading Account Selected</p>
                <p className="text-text-secondary mt-1">
                  Create or select a trading account in the Accounts tab to view its sync API key and test the webhook pipeline.
                </p>
              </div>
            </div>
          ) : (
            <>
              {/* Credentials Card */}
              <div className="bg-bg-surface border border-border-subtle rounded-lg p-4 space-y-3.5">
                {/* Auto-Sync Status Toggle */}
                {onToggleSync && (
                  <div className="flex items-center justify-between pb-3 border-b border-border-subtle">
                    <div>
                      <span className="text-xs font-medium text-text-primary block">
                        Webhook Ingestion Status
                      </span>
                      <span className="text-[11px] text-text-secondary">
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
                          : 'bg-bg-elevated text-text-secondary border-border-subtle hover:bg-bg-elevated'
                      }`}
                    >
                      {isTogglingSync ? 'Updating...' : isSyncEnabled ? 'Enabled' : 'Enable Sync'}
                    </button>
                  </div>
                )}

                {/* Per-Account Secret API Key */}
                <div>
                  <label className="block text-[11px] font-medium text-text-muted uppercase tracking-[0.06em] mb-1">
                    Account Secret API Key
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      readOnly
                      value={apiKey}
                      placeholder="No sync key generated yet — click Rotate Key"
                      className="w-full bg-bg-canvas border border-border-subtle rounded-md px-3 py-1.5 text-xs font-mono text-text-secondary placeholder:text-text-muted outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => copyToClipboard(apiKey, 'key')}
                      disabled={!apiKey}
                      className="bg-bg-elevated hover:bg-bg-elevated border border-border-subtle text-text-primary p-2 rounded-md text-xs transition-colors flex items-center gap-1 shrink-0 font-medium cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      {copiedField === 'key' ? (
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                      ) : (
                        <Copy className="w-3.5 h-3.5 text-text-secondary" />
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
                        className="bg-bg-elevated hover:bg-amber-500/15 border border-border-subtle hover:border-amber-500/30 text-text-primary hover:text-amber-300 p-2 rounded-md text-xs transition-colors flex items-center gap-1 shrink-0 font-medium cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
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
                          className="bg-bg-elevated hover:bg-bg-elevated border border-border-subtle text-text-secondary px-2.5 py-2 rounded-md text-xs transition-colors cursor-pointer"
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
                  <label className="block text-[11px] font-medium text-text-muted uppercase tracking-[0.06em] mb-1">
                    Account ID (EA InpAccountId)
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      readOnly
                      value={accountId}
                      className="w-full bg-bg-canvas border border-border-subtle rounded-md px-3 py-1.5 text-xs font-mono text-text-secondary outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => copyToClipboard(accountId, 'accountId')}
                      disabled={!accountId}
                      className="bg-bg-elevated hover:bg-bg-elevated border border-border-subtle text-text-primary p-2 rounded-md text-xs transition-colors flex items-center gap-1 shrink-0 font-medium cursor-pointer disabled:opacity-40"
                    >
                      {copiedField === 'accountId' ? (
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                      ) : (
                        <Copy className="w-3.5 h-3.5 text-text-secondary" />
                      )}
                      <span>{copiedField === 'accountId' ? 'Copied' : 'Copy'}</span>
                    </button>
                  </div>
                </div>

                {/* Webhook Endpoint URL */}
                <div>
                  <label className="block text-[11px] font-medium text-text-muted uppercase tracking-[0.06em] mb-1">
                    Webhook Endpoint URL
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      readOnly
                      value={webhookUrl}
                      className="w-full bg-bg-canvas border border-border-subtle rounded-md px-3 py-1.5 text-xs font-mono text-text-secondary outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => copyToClipboard(webhookUrl, 'url')}
                      className="bg-bg-elevated hover:bg-bg-elevated border border-border-subtle text-text-primary p-2 rounded-md text-xs transition-colors flex items-center gap-1 shrink-0 font-medium cursor-pointer"
                    >
                      {copiedField === 'url' ? (
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                      ) : (
                        <Copy className="w-3.5 h-3.5 text-text-secondary" />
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
            <label className="block text-[11px] font-medium text-text-secondary uppercase tracking-[0.06em] mb-2">
              Download Sync Expert Advisors (EAs)
            </label>
            <div className="grid grid-cols-2 gap-3">
              <a
                href="/downloads/ApexJournalSync.mq5"
                download="ApexJournalSync.mq5"
                className="flex items-center justify-between p-3 rounded-md bg-bg-surface border border-border-subtle hover:border-border-subtle transition-colors group cursor-pointer"
              >
                <div className="flex items-center gap-2.5">
                  <div className="w-7 h-7 rounded bg-bg-elevated text-text-secondary flex items-center justify-center font-bold text-xs">
                    5
                  </div>
                  <div>
                    <span className="text-xs font-medium text-text-primary block group-hover:text-text-primary transition-colors">
                      MetaTrader 5 EA
                    </span>
                    <span className="text-[10px] text-text-muted font-mono">ApexJournalSync.mq5</span>
                  </div>
                </div>
                <Download className="w-4 h-4 text-text-secondary group-hover:text-text-primary transition-colors" strokeWidth={1.5} />
              </a>

              <a
                href="/downloads/ApexJournalSync.mq4"
                download="ApexJournalSync.mq4"
                className="flex items-center justify-between p-3 rounded-md bg-bg-surface border border-border-subtle hover:border-border-subtle transition-colors group cursor-pointer"
              >
                <div className="flex items-center gap-2.5">
                  <div className="w-7 h-7 rounded bg-bg-elevated text-text-secondary flex items-center justify-center font-bold text-xs">
                    4
                  </div>
                  <div>
                    <span className="text-xs font-medium text-text-primary block group-hover:text-text-primary transition-colors">
                      MetaTrader 4 EA
                    </span>
                    <span className="text-[10px] text-text-muted font-mono">ApexJournalSync.mq4</span>
                  </div>
                </div>
                <Download className="w-4 h-4 text-text-secondary group-hover:text-text-primary transition-colors" strokeWidth={1.5} />
              </a>
            </div>
          </div>

          {/* Step-by-Step Instructions */}
          <div className="space-y-2">
            <span className="text-[11px] font-medium text-text-secondary uppercase tracking-[0.06em] block font-heading">
              Terminal Setup Guide
            </span>
            <div className="text-xs text-text-secondary space-y-2 bg-bg-canvas/60 border border-border-subtle rounded-md p-3.5 leading-relaxed font-sans">
              <p className="flex items-start gap-2">
                <strong className="text-text-secondary font-mono">1.</strong>
                <span>Open MT4/MT5 → <strong>File</strong> → <strong>Open Data Folder</strong> → drop the EA inside <code>MQL5/Experts</code> (or <code>MQL4/Experts</code>).</span>
              </p>
              <p className="flex items-start gap-2">
                <strong className="text-text-secondary font-mono">2.</strong>
                <span>In MT4/MT5: Go to <strong>Tools → Options → Expert Advisors</strong>. Check <strong>&quot;Allow WebRequest for listed URL&quot;</strong> and add: <code className="text-text-secondary bg-bg-elevated px-1.5 py-0.5 rounded font-mono">{webhookUrl}</code></span>
              </p>
              <p className="flex items-start gap-2">
                <strong className="text-text-secondary font-mono">3.</strong>
                <span>Drag the EA onto any chart, paste your <strong>API Key</strong> and <strong>Account ID</strong> in the Inputs tab, and click OK. Any closed trade will stream live into your journal!</span>
              </p>
            </div>
          </div>

          {/* Webhook Connection Test Section */}
          <div className="pt-2 border-t border-border-subtle flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <span className="text-xs font-semibold text-text-primary block">Verify Webhook Endpoint</span>
              <span className="text-[11px] text-text-secondary">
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
              className="flex items-center justify-center gap-2 bg-bg-surface hover:bg-bg-elevated border border-border-subtle hover:border-border-strong text-text-primary px-3.5 py-2 rounded-md text-xs font-medium transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer shrink-0"
            >
              <Play className="w-3.5 h-3.5 fill-current text-text-secondary" strokeWidth={1.5} />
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
            </>
          )}

          {metaApiEnabled && activeSyncTab === 'cloud' && (
            <div className="space-y-4">
              {!selectedAccount ? (
                <div className="bg-bg-surface border border-amber-500/25 rounded-md p-4 flex items-start gap-3 text-xs text-amber-200">
                  <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-semibold">No Trading Account Selected</p>
                    <p className="text-text-secondary mt-1">
                      Select a trading account before connecting a cloud terminal.
                    </p>
                  </div>
                </div>
              ) : isMetaApiConnected ? (
                <div className="bg-bg-surface border border-border-subtle rounded-md p-4 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <Cloud className="w-4 h-4 text-text-secondary" />
                      <span className="text-sm font-medium text-text-primary">
                        MetaApi Cloud is connected
                      </span>
                    </div>
                    <span
                      className={`rounded-md border px-2.5 py-1 text-[10px] font-semibold tracking-[0.06em] ${stateBadgeClass}`}
                    >
                      {metaApiState}
                    </span>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="rounded-md bg-bg-canvas border border-border-subtle p-3">
                      <span className="block text-[11px] uppercase tracking-[0.06em] text-text-muted">
                        Last Synced
                      </span>
                      <span className="mt-1 block text-xs text-text-secondary font-mono tabular-nums">
                        {lastSyncedLabel}
                      </span>
                    </div>
                    <div className="rounded-md bg-bg-canvas border border-border-subtle p-3">
                      <span className="block text-[11px] uppercase tracking-[0.06em] text-text-muted">
                        Platform
                      </span>
                      <span className="mt-1 block text-xs text-text-secondary">
                        {selectedAccount.platform || 'MetaTrader'}
                      </span>
                    </div>
                  </div>

                  {selectedAccount.syncError && (
                    <div className="rounded-md border border-rose-500/20 bg-rose-500/[0.07] p-3 text-xs text-rose-300">
                      {selectedAccount.syncError}
                    </div>
                  )}

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={handleCloudSync}
                      disabled={isCloudBusy}
                      className="inline-flex items-center gap-2 rounded-md bg-accent px-3.5 py-2 text-xs font-semibold text-accent-foreground transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <RefreshCw className={`h-3.5 w-3.5 ${isCloudBusy ? 'animate-spin' : ''}`} />
                      {isCloudBusy ? 'Syncing...' : 'Sync Now'}
                    </button>
                    <button
                      type="button"
                      onClick={handleCloudDisconnect}
                      disabled={isCloudBusy}
                      className="rounded-md border border-rose-500/25 bg-rose-500/[0.08] px-3.5 py-2 text-xs font-semibold text-rose-300 transition-colors hover:bg-rose-500/[0.15] disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {isCloudBusy ? 'Working...' : 'Disconnect'}
                    </button>
                  </div>
                </div>
              ) : (
                <form
                  key={selectedAccount?.id}
                  onSubmit={handleCloudConnect}
                  className="space-y-4 rounded-lg border border-border-subtle bg-bg-surface p-4"
                >
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="space-y-1.5 text-xs text-text-secondary">
                      <span className="block text-[11px] font-medium uppercase tracking-[0.06em] text-text-muted">
                        Platform
                      </span>
                      <select
                        value={cloudPlatform}
                        onChange={(event) =>
                          setCloudPlatform(event.target.value as 'mt5' | 'mt4')
                        }
                        className="w-full rounded-md border border-border-subtle bg-bg-canvas px-3 py-2 text-xs font-mono tabular-nums text-text-primary outline-none focus:border-border-strong"
                      >
                        <option value="mt5">MT5</option>
                        <option value="mt4">MT4</option>
                      </select>
                    </label>

                    <label className="space-y-1.5 text-xs text-text-secondary">
                      <span className="block text-[11px] font-medium uppercase tracking-[0.06em] text-text-muted">
                        Account Number / Login
                      </span>
                      <input
                        type="text"
                        name="login"
                        autoComplete="username"
                        required
                        defaultValue={selectedAccount.accountNumber}
                        className="w-full rounded-md border border-border-subtle bg-bg-canvas px-3 py-2 text-xs font-mono tabular-nums text-text-primary outline-none focus:border-border-strong"
                      />
                    </label>

                    <label className="space-y-1.5 text-xs text-text-secondary">
                      <span className="block text-[11px] font-medium uppercase tracking-[0.06em] text-text-muted">
                        Broker Server
                      </span>
                      <input
                        type="text"
                        name="server"
                        required
                        placeholder="Exness-MT5Real"
                        defaultValue={selectedAccount.server}
                        className="w-full rounded-md border border-border-subtle bg-bg-canvas px-3 py-2 text-xs font-mono tabular-nums text-text-primary outline-none focus:border-border-strong"
                      />
                      <span className="block text-[10px] text-text-muted">
                        For example: Exness-MT5Real or ICMarketsSC-Demo
                      </span>
                    </label>

                    <label className="space-y-1.5 text-xs text-text-secondary">
                      <span className="block text-[11px] font-medium uppercase tracking-[0.06em] text-text-muted">
                        Lookback Days
                      </span>
                      <input
                        type="number"
                        min="1"
                        step="1"
                        required
                        value={cloudLookbackDays}
                        onChange={(event) => setCloudLookbackDays(event.target.value)}
                        className="w-full rounded-md border border-border-subtle bg-bg-canvas px-3 py-2 text-xs font-mono tabular-nums text-text-primary outline-none focus:border-border-strong"
                      />
                    </label>

                    <label className="space-y-1.5 text-xs text-text-secondary sm:col-span-2">
                      <span className="block text-[11px] font-medium uppercase tracking-[0.06em] text-text-muted">
                        Investor (Read-Only) Password
                      </span>
                      <input
                        type="password"
                        name="password"
                        autoComplete="new-password"
                        required
                        className="w-full rounded-md border border-border-subtle bg-bg-canvas px-3 py-2 text-xs text-text-primary outline-none focus:border-border-strong"
                      />
                      <span className="block text-[11px] text-emerald-300/90">
                        Never stored by ApexJournal — sent securely over HTTPS directly to MetaApi.
                      </span>
                    </label>
                  </div>

                  <button
                    type="submit"
                    disabled={isCloudBusy}
                    className="inline-flex items-center gap-2 rounded-md bg-accent px-3.5 py-2 text-xs font-semibold text-accent-foreground transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <Cloud className={`h-3.5 w-3.5 ${isCloudBusy ? 'animate-pulse' : ''}`} />
                    {isCloudBusy ? 'Provisioning & syncing cloud terminal… this can take 30–60s' : 'Connect Cloud Terminal'}
                  </button>
                </form>
              )}

              {isCloudBusy && !isMetaApiConnected && (
                <p className="text-xs text-text-secondary">
                  Provisioning &amp; syncing cloud terminal… this can take 30–60s.
                </p>
              )}

              {cloudStatus && (
                <div
                  role="status"
                  className={`rounded-md border p-3 text-xs ${
                    cloudStatus.type === 'success'
                      ? 'border-emerald-500/25 bg-emerald-500/10 text-emerald-300'
                      : 'border-rose-500/25 bg-rose-500/10 text-rose-300'
                  }`}
                >
                  {cloudStatus.text}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
