'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { TradingAccount, Trade, AccountStage, AccountStatus } from '../../types/trade';
import { EquityCurve } from './EquityCurve';
import { CalendarHeatmap } from './CalendarHeatmap';
import { TradingPerformanceSummary } from './TradingPerformanceSummary';
import { TradeTable } from './TradeTable';
import { calculateAccountStats } from '../../lib/forex-math';
import { getTradeDateStr } from '../../lib/analytics-math';
import {
  Zap,
  Upload,
  ArrowUpRight,
  ArrowLeft,
  Plus,
  Edit2,
  Trash2,
  X,
  Check,
  GraduationCap,
  Target,
  Crown,
  ShieldCheck,
  Wallet,
  MoreVertical,
  List,
  LayoutGrid,
  ChevronDown,
  CheckCircle2,
  BarChart3,
  LineChart,
  Calendar as CalendarIcon,
  ListOrdered,
  Cloud,
} from 'lucide-react';
import { isMetaApiEnabled } from '../../lib/supabase';
import {
  getAccountFirm,
  getAccountStage,
  getAccountStageLabel,
  getLegacyAccountCategory,
  getLegacyAccountPhase,
  normalizeAccountStatus,
} from '../../lib/account-utils';

const createUniqueId = (prefix: string) =>
  `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2)}`;
const createAccountNumber = () => String(Math.floor(10000000 + Math.random() * 9000000));
const getShortSyncTimestamp = (value?: string) => {
  if (!value) return 'Not synced yet';
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? 'Unknown sync time'
    : date.toLocaleString(undefined, {
        month: 'short',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
      });
};
const getMetaApiStateClass = (state?: TradingAccount['metaapiState']) => {
  switch (state) {
    case 'ERROR':
      return 'border-rose-500/25 bg-rose-500/10 text-rose-300';
    case 'DEPLOYING':
    case 'SYNCING':
      return 'border-amber-500/25 bg-amber-500/10 text-amber-300';
    case 'DEPLOYED':
      return 'border-emerald-500/25 bg-emerald-500/10 text-emerald-300';
    default:
      return 'border-slate-500/25 bg-slate-500/10 text-text-secondary';
  }
};

interface AccountsViewProps {
  accounts: TradingAccount[];
  selectedAccountId: string;
  onSelectAccount: (id: string) => void;
  onNavigateToOverview?: (id?: string) => void;
  trades: Trade[];
  onOpenSyncModal: () => void;
  onOpenImportModal: () => void;
  onAddAccount?: (account: TradingAccount) => void;
  onUpdateAccount?: (account: TradingAccount) => void;
  onDeleteAccount?: (id: string) => void;
  onDeleteTrade?: (id: string) => void;
  onEditTrade?: (trade: Trade) => void;
  onOpenNewTrade?: (accountId?: string) => void;
}

export const AccountsView: React.FC<AccountsViewProps> = ({
  accounts,
  selectedAccountId,
  onSelectAccount,
  trades,
  onOpenSyncModal,
  onOpenImportModal,
  onAddAccount,
  onUpdateAccount,
  onDeleteAccount,
  onDeleteTrade,
  onEditTrade,
  onOpenNewTrade,
}) => {
  const metaApiEnabled = isMetaApiEnabled();
  const [viewMode, setViewMode] = useState<'list' | 'grid'>('list');
  const [accountFilter, setAccountFilter] = useState<'ALL' | 'ACTIVE' | 'FUNDED' | 'EVALUATIONS' | 'ARCHIVED'>('ALL');
  const [showInactiveAccounts, setShowInactiveAccounts] = useState(false);
  const [typeFilter, setTypeFilter] = useState<string>('ALL');
  const [phaseFilter, setPhaseFilter] = useState<string>('ALL');
  const [activeMenuId, setActiveMenuId] = useState<string | null>(null);

  const [traderName, setTraderName] = useState('benisson');

  useEffect(() => {
    const timer = setTimeout(() => {
      const saved = localStorage.getItem('apex_profile_name');
      if (saved && saved.trim()) {
        setTraderName(saved.trim());
      }
    }, 0);
    return () => clearTimeout(timer);
  }, []);

  // Modal State
  const [isAccountModalOpen, setIsAccountModalOpen] = useState(false);
  const [editingAccount, setEditingAccount] = useState<TradingAccount | null>(null);

  // Form State
  const [formName, setFormName] = useState('');
  const [formBroker, setFormBroker] = useState('');
  const [formFirm, setFormFirm] = useState('');
  const [formAccountNumber, setFormAccountNumber] = useState('');
  const [formStage, setFormStage] = useState<AccountStage>('evaluation_1');
  const [formStatus, setFormStatus] = useState<AccountStatus>('active');
  const [formPlatform, setFormPlatform] = useState('MT5');
  const [formEnvironment, setFormEnvironment] = useState('Live');
  const [formCurrency, setFormCurrency] = useState('USD');
  const [formInitialBalance, setFormInitialBalance] = useState('50000');
  const [formAccountSize, setFormAccountSize] = useState('50000');

  const openAddModal = () => {
    setEditingAccount(null);
    setFormName('');
    setFormBroker('');
    setFormFirm('');
    setFormAccountNumber('');
    setFormStage('evaluation_1');
    setFormStatus('active');
    setFormPlatform('MT5');
    setFormEnvironment('Live');
    setFormCurrency('USD');
    setFormInitialBalance('50000');
    setFormAccountSize('50000');
    setIsAccountModalOpen(true);
  };

  const openEditModal = (acc: TradingAccount) => {
    setEditingAccount(acc);
    setFormName(acc.name);
    setFormBroker(acc.broker);
    setFormFirm(getAccountFirm(acc));
    setFormAccountNumber(acc.accountNumber);
    setFormStage(getAccountStage(acc));
    setFormStatus(normalizeAccountStatus(acc.status));
    setFormPlatform(acc.platform || 'MT5');
    setFormEnvironment(acc.environment || acc.server || 'Live');
    setFormCurrency(acc.currency || 'USD');
    setFormInitialBalance(acc.initialBalance.toString());
    setFormAccountSize((acc.accountSize ?? acc.initialBalance).toString());
    setIsAccountModalOpen(true);
    setActiveMenuId(null);
  };

  const handleSaveAccount = (e: React.FormEvent) => {
    e.preventDefault();
    const initBal = parseFloat(String(formInitialBalance).replace(/[^0-9.]/g, '')) || 50000;
    const accSize = parseFloat(String(formAccountSize).replace(/[^0-9.]/g, '')) || initBal;

    if (editingAccount) {
      const pnl = editingAccount.currentBalance - editingAccount.initialBalance;
      const updated: TradingAccount = {
        ...editingAccount,
        name: formName.trim() || 'Main Trading Account',
        broker: formBroker.trim() || 'FundingPips',
        firm: formFirm.trim() || 'Other',
        accountNumber: formAccountNumber.trim() || '—',
        accountType: getLegacyAccountCategory(formStage),
        phase: getLegacyAccountPhase(formStage),
        stage: formStage,
        status: formStatus,
        platform: formPlatform,
        environment: formEnvironment,
        server: formEnvironment,
        currency: formCurrency,
        initialBalance: initBal,
        accountSize: accSize || initBal,
        currentBalance: Number((initBal + pnl).toFixed(2)),
        isLive: formEnvironment === 'Live' || formStage === 'personal' || formStage === 'funded',
      };
      onUpdateAccount?.(updated);
      if (inspectingAccount?.id === updated.id) {
        setInspectingAccount(updated);
      }
    } else {
      const newAcc: TradingAccount = {
        id: createUniqueId('acc'),
        name: formName.trim() || 'Main Trading Account',
        broker: formBroker.trim() || 'FundingPips',
        firm: formFirm.trim() || 'Other',
        accountNumber: formAccountNumber.trim() || createAccountNumber(),
        accountType: getLegacyAccountCategory(formStage),
        phase: getLegacyAccountPhase(formStage),
        stage: formStage,
        status: formStatus,
        platform: formPlatform,
        environment: formEnvironment,
        server: formEnvironment,
        currency: formCurrency,
        initialBalance: initBal,
        accountSize: accSize || initBal,
        currentBalance: initBal,
        isLive: formEnvironment === 'Live' || formStage === 'personal' || formStage === 'funded',
        syncEnabled: false,
      };
      onAddAccount?.(newAcc);
      onSelectAccount(newAcc.id);
      setInspectingAccount(newAcc);
      setInspectTab('ALL');
    }
    setIsAccountModalOpen(false);
  };

  // Dedicated Full-Screen Account Details View State
  const [inspectingAccount, setInspectingAccount] = useState<TradingAccount | null>(null);
  const [inspectTab, setInspectTab] = useState<'ALL' | 'EQUITY' | 'CALENDAR' | 'TRADES'>('ALL');
  const [inspectDateStr, setInspectDateStr] = useState<string | null>(null);

  const currentInspectingAccount = inspectingAccount
    ? accounts.find((a) => a.id === inspectingAccount.id) || inspectingAccount
    : null;

  const inspectingTrades = useMemo(() => {
    if (!currentInspectingAccount) return [];
    return trades.filter((t) => t.accountId === currentInspectingAccount.id);
  }, [trades, currentInspectingAccount]);

  const inspectingStats = useMemo(() => {
    if (!currentInspectingAccount) return null;
    return calculateAccountStats(inspectingTrades, currentInspectingAccount.initialBalance || 0);
  }, [inspectingTrades, currentInspectingAccount]);

  const displayedInspectTrades = useMemo(() => {
    if (!inspectDateStr) return inspectingTrades;
    return inspectingTrades.filter((t) => getTradeDateStr(t) === inspectDateStr || t.closeTime.startsWith(inspectDateStr));
  }, [inspectingTrades, inspectDateStr]);

  const handleInspectAccount = (acc: TradingAccount) => {
    setInspectingAccount(acc);
    setInspectTab('ALL');
    setInspectDateStr(null);
    setActiveMenuId(null);
  };

  const handleAccountClick = (id: string) => {
    const acc = accounts.find((a) => a.id === id);
    if (acc) {
      onSelectAccount(id);
      handleInspectAccount(acc);
    }
  };



  const renderSparkline = (acc: TradingAccount, accountTrades: Trade[]) => {
    let points: number[] = [];
    if (accountTrades.length >= 1) {
      const sortedTrades = [...accountTrades].sort(
        (a, b) => new Date(a.closeTime).getTime() - new Date(b.closeTime).getTime()
      );
      let running = acc.initialBalance;
      points.push(running);
      sortedTrades.forEach((t) => {
        running += t.netPnl;
        points.push(running);
      });
    } else {
      points = [acc.initialBalance, acc.initialBalance];
    }

    const min = Math.min(...points);
    const max = Math.max(...points);
    const range = max - min || (min > 0 ? min * 0.1 : 1);
    const width = 140;
    const height = 28;
    const padding = 3;

    const pathD = points
      .map((val, idx) => {
        const x = (idx / (points.length - 1 || 1)) * width;
        const y =
          max === min
            ? height / 2
            : height - padding - ((val - min) / range) * (height - padding * 2);
        return `${idx === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
      })
      .join(' ');

    const isProfit = acc.currentBalance >= acc.initialBalance;
    const strokeColor = isProfit ? '#10b981' : '#f43f5e';

    return (
      <div className="flex items-center justify-between gap-3 pt-3 border-t border-border-subtle">
        <span className="text-[10px] font-mono text-text-muted uppercase tracking-[0.06em]">
          Equity Sparkline
        </span>
        <div className="w-[120px] h-6 flex items-center justify-end">
          <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-full overflow-visible">
            <path
              d={pathD}
              fill="none"
              stroke={strokeColor}
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </div>
      </div>
    );
  };

  // Filter accounts
  const filteredAccounts = accounts
    .filter((acc) => {
      const status = normalizeAccountStatus(acc.status);
      const stage = getAccountStage(acc);
      if (accountFilter === 'ACTIVE' && status !== 'active') return false;
      if (accountFilter === 'FUNDED' && stage !== 'funded') return false;
      if (accountFilter === 'EVALUATIONS' && stage !== 'evaluation_1' && stage !== 'evaluation_2') return false;
      if (accountFilter === 'ARCHIVED' && status !== 'archived' && status !== 'breached') return false;
      if (typeFilter !== 'ALL' && acc.accountType !== typeFilter) return false;
      if (phaseFilter !== 'ALL' && acc.phase !== phaseFilter) return false;
      return true;
    })
    .sort((a, b) => getAccountFirm(a).localeCompare(getAccountFirm(b)));

  const inactiveAccounts = filteredAccounts.filter((account) => {
    const status = normalizeAccountStatus(account.status);
    return status === 'archived' || status === 'breached';
  });
  const displayedAccounts = filteredAccounts.filter((account) => {
    const status = normalizeAccountStatus(account.status);
    return showInactiveAccounts || accountFilter === 'ARCHIVED' || (status !== 'archived' && status !== 'breached');
  });

  const getAccountIcon = (acc: TradingAccount) => {
    const stage = getAccountStage(acc);
    if (stage === 'evaluation_2') {
      return (
        <div className="w-10 h-10 rounded-md bg-bg-elevated border border-border-subtle text-text-secondary flex items-center justify-center shrink-0">
          <Target className="w-4 h-4" strokeWidth={1.5} />
        </div>
      );
    }
    if (stage === 'evaluation_1') {
      return (
        <div className="w-10 h-10 rounded-md bg-bg-elevated border border-border-subtle text-text-secondary flex items-center justify-center shrink-0">
          <GraduationCap className="w-4 h-4" strokeWidth={1.5} />
        </div>
      );
    }
    if (stage === 'funded') {
      return (
        <div className="w-10 h-10 rounded-md bg-bg-elevated border border-border-subtle text-text-secondary flex items-center justify-center shrink-0">
          <Crown className="w-4 h-4" strokeWidth={1.5} />
        </div>
      );
    }
    if (stage === 'personal') {
      return (
        <div className="w-10 h-10 rounded-md bg-bg-elevated border border-border-subtle text-text-secondary flex items-center justify-center shrink-0">
          <ShieldCheck className="w-4 h-4" strokeWidth={1.5} />
        </div>
      );
    }
    return (
      <div className="w-10 h-10 rounded-md bg-bg-elevated border border-border-subtle text-text-secondary flex items-center justify-center shrink-0">
        <Wallet className="w-4 h-4" strokeWidth={1.5} />
      </div>
    );
  };

  const getStatusBadge = (acc: TradingAccount) => {
    const status = normalizeAccountStatus(acc.status);

    if (status === 'passed') {
      return (
        <span className="px-3 py-0.5 rounded-md text-xs font-mono font-medium bg-bg-elevated text-text-secondary border border-border-subtle">
          Passed
        </span>
      );
    }
    if (status === 'breached') {
      return (
        <span className="px-3 py-0.5 rounded-md text-xs font-mono font-medium bg-rose-500/10 text-rose-300 border border-rose-500/25">
          Not Passed
        </span>
      );
    }
    if (status === 'archived') {
      return (
        <span className="px-3 py-0.5 rounded-md text-xs font-mono font-medium bg-bg-elevated text-text-muted border border-border-subtle">
          Archived
        </span>
      );
    }
    if (getAccountStage(acc) === 'funded') {
      return (
        <span className="px-3 py-0.5 rounded-md text-xs font-mono font-medium bg-bg-elevated text-text-secondary border border-border-subtle">
          Funded
        </span>
      );
    }
    return (
      <span className="px-3 py-0.5 rounded-md text-xs font-mono font-medium bg-bg-elevated text-text-secondary border border-border-subtle">
        Active
      </span>
    );
  };

  const renderAccountModal = () => {
    if (!isAccountModalOpen) return null;
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-150">
        <div className="bg-bg-elevated border border-border-subtle rounded-lg w-full max-w-md overflow-hidden">
          <div className="p-4 px-5 border-b border-border-subtle flex items-center justify-between bg-bg-surface">
            <h3 className="font-semibold text-text-primary text-sm tracking-tight font-heading">
              {editingAccount ? 'Edit Account Configuration' : 'Add Trading Account'}
            </h3>
            <button
              type="button"
              onClick={() => setIsAccountModalOpen(false)}
              className="text-text-secondary hover:text-text-primary transition-colors cursor-pointer p-1"
            >
              <X className="w-4 h-4" strokeWidth={1.5} />
            </button>
          </div>

          <form onSubmit={handleSaveAccount} className="p-5 space-y-4">
            {/* ACCOUNT NAME */}
            <div>
              <label className="text-[11px] font-semibold text-text-secondary uppercase tracking-[0.06em] block mb-1.5 font-heading">
                Account Name
              </label>
              <input
                type="text"
                required
                placeholder="Main Trading Account"
                value={formName}
                onChange={(e) => setFormName(e.target.value)}
                className="w-full bg-bg-canvas border border-border-subtle focus:border-border-strong rounded-md px-3 py-2 text-xs text-text-primary placeholder:text-text-muted focus:outline-none transition-colors"
              />
            </div>

            {/* FIRM & BROKER */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-[11px] font-semibold text-text-secondary uppercase tracking-[0.06em] block mb-1.5 font-heading">
                  Firm
                </label>
                <input
                  type="text"
                  list="account-firm-options"
                  placeholder="Equity Edge, Funding Pips, Personal..."
                  value={formFirm}
                  onChange={(e) => setFormFirm(e.target.value)}
                  className="w-full bg-bg-canvas border border-border-subtle focus:border-border-strong rounded-md px-3 py-2 text-xs text-text-primary placeholder:text-text-muted focus:outline-none transition-colors"
                />
                <datalist id="account-firm-options">
                  <option value="Equity Edge" />
                  <option value="Funding Pips" />
                  <option value="Personal" />
                  <option value="Other" />
                </datalist>
              </div>

              <div>
                <label className="text-[11px] font-semibold text-text-secondary uppercase tracking-[0.06em] block mb-1.5 font-heading">
                  Broker / Platform
                </label>
                <input
                  type="text"
                  placeholder="Broker name"
                  value={formBroker}
                  onChange={(e) => setFormBroker(e.target.value)}
                  className="w-full bg-bg-canvas border border-border-subtle focus:border-border-strong rounded-md px-3 py-2 text-xs text-text-primary placeholder:text-text-muted focus:outline-none transition-colors"
                />
              </div>
            </div>

            {/* ACCOUNT STAGE & ID */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-[11px] font-semibold text-text-secondary uppercase tracking-[0.06em] block mb-1.5 font-heading">
                  Stage
                </label>
                <select
                  value={formStage}
                  onChange={(e) => setFormStage(e.target.value as AccountStage)}
                  className="w-full bg-bg-canvas border border-border-subtle focus:border-border-strong rounded-md px-3 py-2 text-xs text-text-primary focus:outline-none cursor-pointer transition-colors"
                >
                  <option value="evaluation_1">Evaluation · Phase 1</option>
                  <option value="evaluation_2">Evaluation · Phase 2</option>
                  <option value="funded">Funded</option>
                  <option value="personal">Personal</option>
                  <option value="demo">Demo</option>
                </select>
              </div>

              <div>
                <label className="text-[11px] font-semibold text-text-secondary uppercase tracking-[0.06em] block mb-1.5 font-heading">
                  Account ID
                </label>
                <input
                  type="text"
                  placeholder="12345678"
                  value={formAccountNumber}
                  onChange={(e) => setFormAccountNumber(e.target.value)}
                  className="w-full bg-bg-canvas border border-border-subtle focus:border-border-strong rounded-md px-3 py-2 text-xs text-text-primary placeholder:text-text-muted focus:outline-none transition-colors font-mono"
                />
              </div>
            </div>

            {/* ACCOUNT STATUS & PLATFORM */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-[11px] font-semibold text-text-secondary uppercase tracking-[0.06em] block mb-1.5 font-heading">
                  Account Status
                </label>
                <select
                  value={formStatus}
                  onChange={(e) => setFormStatus(e.target.value as AccountStatus)}
                  className="w-full bg-bg-canvas border border-border-subtle focus:border-border-strong rounded-md px-3 py-2 text-xs text-text-primary focus:outline-none cursor-pointer transition-colors"
                >
                  <option value="active">Active</option>
                  <option value="passed">Passed</option>
                  <option value="breached">Breached</option>
                  <option value="archived">Archived</option>
                </select>
              </div>

              <div>
                <label className="text-[11px] font-semibold text-text-secondary uppercase tracking-[0.06em] block mb-1.5 font-heading">
                  Platform
                </label>
                <select
                  value={formPlatform}
                  onChange={(e) => setFormPlatform(e.target.value)}
                  className="w-full bg-bg-canvas border border-border-subtle focus:border-border-strong rounded-md px-3 py-2 text-xs text-text-primary focus:outline-none cursor-pointer transition-colors"
                >
                  <option value="MT5">MT5</option>
                  <option value="MT4">MT4</option>
                  <option value="cTrader">cTrader</option>
                  <option value="TradingView">TradingView</option>
                  <option value="DXtrade">DXtrade</option>
                  <option value="Match-Trader">Match-Trader</option>
                </select>
              </div>
            </div>

            {/* ENVIRONMENT & CURRENCY */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-[11px] font-semibold text-text-secondary uppercase tracking-[0.06em] block mb-1.5 font-heading">
                  Environment
                </label>
                <select
                  value={formEnvironment}
                  onChange={(e) => setFormEnvironment(e.target.value)}
                  className="w-full bg-bg-canvas border border-border-subtle focus:border-border-strong rounded-md px-3 py-2 text-xs text-text-primary focus:outline-none cursor-pointer transition-colors"
                >
                  <option value="Live">Live</option>
                  <option value="Demo">Demo</option>
                  <option value="Simulated">Simulated</option>
                </select>
              </div>

              <div>
                <label className="text-[11px] font-semibold text-text-secondary uppercase tracking-[0.06em] block mb-1.5 font-heading">
                  Currency
                </label>
                <select
                  value={formCurrency}
                  onChange={(e) => setFormCurrency(e.target.value)}
                  className="w-full bg-bg-canvas border border-border-subtle focus:border-border-strong rounded-md px-3 py-2 text-xs font-mono text-text-primary focus:outline-none cursor-pointer transition-colors"
                >
                  <option value="USD">USD ($)</option>
                  <option value="EUR">EUR (€)</option>
                  <option value="GBP">GBP (£)</option>
                  <option value="JPY">JPY (¥)</option>
                  <option value="AUD">AUD ($)</option>
                  <option value="CAD">CAD ($)</option>
                  <option value="CHF">CHF (Fr)</option>
                  <option value="NZD">NZD ($)</option>
                </select>
              </div>
            </div>

            {/* STARTING BALANCE */}
            <div>
              <label className="text-[11px] font-semibold text-text-secondary uppercase tracking-[0.06em] block mb-1.5 font-heading">
                Starting Balance
              </label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-text-secondary text-xs font-mono">$</span>
                <input
                  type="number"
                  step="any"
                  placeholder="50,000"
                  value={formInitialBalance}
                  onChange={(e) => {
                    const val = e.target.value;
                    setFormInitialBalance(val);
                    if (!formAccountSize || formAccountSize === formInitialBalance) {
                      setFormAccountSize(val);
                    }
                  }}
                  className="w-full bg-bg-canvas border border-border-subtle focus:border-border-strong rounded-md pl-7 pr-3 py-2 text-xs text-text-primary placeholder:text-text-muted focus:outline-none transition-colors font-mono"
                />
              </div>
            </div>

            {/* ACCOUNT SIZE */}
            <div>
              <label className="text-[11px] font-semibold text-text-secondary uppercase tracking-[0.06em] block mb-1.5 font-heading">
                Account Size
              </label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-text-secondary text-xs font-mono">$</span>
                <input
                  type="number"
                  step="any"
                  required
                  placeholder="50,000"
                  value={formAccountSize}
                  onChange={(e) => setFormAccountSize(e.target.value)}
                  className="w-full bg-bg-canvas border border-border-subtle focus:border-border-strong rounded-md pl-7 pr-3 py-2 text-xs text-text-primary placeholder:text-text-muted focus:outline-none transition-colors font-mono"
                />
              </div>
            </div>

            {/* ACTIONS FOOTER */}
            <div className="pt-3 border-t border-border-subtle flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setIsAccountModalOpen(false)}
                className="px-4 py-2 rounded-md text-xs font-medium text-text-secondary hover:text-text-primary hover:bg-bg-elevated transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="flex items-center gap-1.5 bg-accent hover:opacity-90 active:opacity-80 text-accent-foreground font-medium text-xs px-4 py-2 rounded-md transition-opacity cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" strokeWidth={2} />
                <span>{editingAccount ? 'Save Changes' : 'Create Account'}</span>
              </button>
            </div>
          </form>
        </div>
      </div>
    );
  };

  // Full-Screen Dedicated Account Analysis View
  if (currentInspectingAccount && inspectingStats) {
    return (
      <div className="space-y-6 animate-in fade-in duration-150">
        {/* Top Header & Navigation Bar */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-2 border-b border-border-subtle">
          <div className="flex items-start sm:items-center gap-3.5 min-w-0 flex-1">
            <button
              onClick={() => {
                setInspectingAccount(null);
                setInspectDateStr(null);
              }}
              className="flex items-center gap-2 text-xs font-semibold text-text-secondary hover:text-text-primary bg-bg-surface hover:bg-bg-elevated border border-border-subtle hover:border-border-strong px-3.5 py-2 rounded-md transition-colors cursor-pointer group shrink-0"
              title="Return to All Accounts"
            >
              <ArrowLeft className="w-4 h-4 group-hover:-translate-x-0.5 transition-transform text-text-secondary group-hover:text-text-primary" />
              <span>All Accounts</span>
            </button>

            <div className="hidden sm:block h-6 w-[1px] bg-bg-elevated" />

            <div className="flex items-center gap-3 min-w-0">
              {getAccountIcon(currentInspectingAccount)}
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h1 className="text-base sm:text-lg font-bold text-text-primary font-heading tracking-tight truncate">
                    {currentInspectingAccount.name}
                  </h1>
                  <span className="text-xs text-text-secondary font-mono">
                    #{currentInspectingAccount.accountNumber}
                  </span>
                  <span className="text-[10px] text-text-secondary bg-bg-elevated border border-border-subtle px-2 py-0.5 rounded font-mono capitalize">
                    {getAccountFirm(currentInspectingAccount)}
                  </span>
                  <span className="text-[10px] text-text-secondary bg-bg-elevated border border-border-strong px-2 py-0.5 rounded font-medium">
                    {getAccountStageLabel(getAccountStage(currentInspectingAccount))}
                  </span>
                  {getStatusBadge(currentInspectingAccount)}
                </div>
                <p className="flex flex-wrap items-center gap-x-1.5 text-xs text-text-secondary mt-0.5 font-mono">
                  {[
                    currentInspectingAccount.platform,
                    currentInspectingAccount.environment || 'Live',
                    currentInspectingAccount.currency,
                    `${inspectingTrades.length} Trades Executed`,
                  ].filter(Boolean).map((item, index) => (
                    <React.Fragment key={`${item}-${index}`}>
                      {index > 0 && <span aria-hidden="true">·</span>}
                      <span>{item}</span>
                    </React.Fragment>
                  ))}
                </p>
              </div>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex items-center gap-1.5 flex-nowrap shrink-0">
            {onOpenNewTrade && (
              <button
                onClick={() => onOpenNewTrade(currentInspectingAccount.id)}
                className="flex items-center gap-1 bg-accent hover:opacity-90 active:opacity-80 text-accent-foreground font-semibold text-xs px-2.5 py-2 rounded-md transition-opacity cursor-pointer shrink-0 whitespace-nowrap"
              >
                <Plus className="w-4 h-4" strokeWidth={2} />
                <span>Log Trade</span>
              </button>
            )}

            {currentInspectingAccount.id === selectedAccountId ? (
              <span className="flex items-center gap-1 text-xs text-text-secondary bg-bg-elevated border border-border-subtle px-2 py-2 rounded-md font-medium shrink-0 whitespace-nowrap">
                <CheckCircle2 className="w-4 h-4" />
                <span className="hidden xl:inline">Active Account</span>
                <span className="xl:hidden">Active</span>
              </span>
            ) : (
              <button
                onClick={() => onSelectAccount(currentInspectingAccount.id)}
                className="flex items-center gap-1 text-xs text-text-secondary hover:text-text-primary bg-bg-surface hover:bg-bg-elevated border border-border-subtle hover:border-border-strong px-2 py-2 rounded-md font-medium transition-colors cursor-pointer shrink-0 whitespace-nowrap"
              >
                <Check className="w-4 h-4" />
                <span className="hidden xl:inline">Set as Active</span>
                <span className="xl:hidden">Active</span>
              </button>
            )}

            <button
              onClick={() => openEditModal(currentInspectingAccount)}
              className="flex items-center gap-1 text-xs text-text-secondary hover:text-text-primary bg-bg-surface hover:bg-bg-elevated border border-border-subtle hover:border-border-strong px-2 py-2 rounded-md font-medium transition-colors cursor-pointer shrink-0 whitespace-nowrap"
              title="Edit Account Configuration"
            >
              <Edit2 className="w-3.5 h-3.5" />
              <span>Edit</span>
            </button>

            <button
              onClick={onOpenSyncModal}
              className="flex items-center gap-1 text-xs text-text-secondary hover:text-text-primary bg-bg-surface hover:bg-bg-elevated border border-border-subtle hover:border-border-strong px-2 py-2 rounded-md transition-colors cursor-pointer shrink-0 whitespace-nowrap"
              title="MT5 / Webhook Synchronization"
            >
              <Zap className="w-3.5 h-3.5 text-text-secondary" />
              <span className="hidden sm:inline">Sync</span>
            </button>

            {onDeleteAccount && (
              <button
                onClick={() => {
                  if (confirm(`Delete account "${currentInspectingAccount.name}"? This removes the account and its trades.`)) {
                    onDeleteAccount(currentInspectingAccount.id);
                    setInspectingAccount(null);
                  }
                }}
                className="p-2 rounded-md text-text-muted hover:text-rose-300 hover:bg-rose-500/10 border border-border-subtle hover:border-rose-500/20 transition-colors cursor-pointer shrink-0"
                title="Delete Account"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* 5 KPI Stat Cards Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3.5">
          <div className="bg-bg-elevated border border-border-subtle rounded-lg p-4">
            <span className="text-[11px] font-medium text-text-secondary uppercase tracking-[0.06em] block font-heading">
              Current Balance
            </span>
            <span className="text-lg sm:text-xl font-bold font-mono text-text-primary mt-1 block">
              ${currentInspectingAccount.currentBalance.toLocaleString('en-US', { minimumFractionDigits: 2 })}
            </span>
            <span className="text-[11px] text-text-muted font-mono mt-0.5 block">
              Start: ${currentInspectingAccount.initialBalance.toLocaleString('en-US')}
            </span>
          </div>

          <div className="bg-bg-elevated border border-border-subtle rounded-lg p-4">
            <span className="text-[11px] font-medium text-text-secondary uppercase tracking-[0.06em] block font-heading">
              Net Realized P&L
            </span>
            <span
              className={`text-lg sm:text-xl font-bold font-mono mt-1 block ${
                inspectingStats.netPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'
              }`}
            >
              {inspectingStats.netPnl >= 0 ? '+' : ''}${inspectingStats.netPnl.toLocaleString('en-US', { minimumFractionDigits: 2 })}
            </span>
            <span
              className={`text-[11px] font-mono mt-0.5 block font-medium ${
                inspectingStats.netPnl >= 0 ? 'text-emerald-400/80' : 'text-rose-400/80'
              }`}
            >
              {currentInspectingAccount.initialBalance > 0
                ? `${inspectingStats.netPnl >= 0 ? '+' : ''}${((inspectingStats.netPnl / currentInspectingAccount.initialBalance) * 100).toFixed(2)}%`
                : '0.00%'}
            </span>
          </div>

          <div className="bg-bg-elevated border border-border-subtle rounded-lg p-4">
            <span className="text-[11px] font-medium text-text-secondary uppercase tracking-[0.06em] block font-heading">
              Win Rate
            </span>
            <span className="text-lg sm:text-xl font-bold font-mono text-text-primary mt-1 block">
              {inspectingStats.winRate.toFixed(1)}%
            </span>
            <span className="text-[11px] text-text-muted font-mono mt-0.5 block">
              {inspectingStats.winningTrades}W / {inspectingStats.losingTrades}L
            </span>
          </div>

          <div className="bg-bg-elevated border border-border-subtle rounded-lg p-4">
            <span className="text-[11px] font-medium text-text-secondary uppercase tracking-[0.06em] block font-heading">
              Profit Factor
            </span>
            <span className="text-lg sm:text-xl font-bold font-mono text-text-primary mt-1 block">
              {inspectingStats.profitFactor.toFixed(2)}
            </span>
            <span className="text-[11px] text-text-muted font-mono mt-0.5 block">
              Max DD: {inspectingStats.maxDrawdown.toFixed(1)}%
            </span>
          </div>

          <div className="bg-bg-elevated border border-border-subtle rounded-lg p-4 col-span-2 sm:col-span-1">
            <span className="text-[11px] font-medium text-text-secondary uppercase tracking-[0.06em] block font-heading">
              Total Trades
            </span>
            <span className="text-lg sm:text-xl font-bold font-mono text-text-primary mt-1 block">
              {inspectingTrades.length}
            </span>
            <span className="text-[11px] text-text-muted font-mono mt-0.5 block">
              Size: ${currentInspectingAccount.accountSize ? currentInspectingAccount.accountSize.toLocaleString('en-US') : currentInspectingAccount.initialBalance.toLocaleString('en-US')}
            </span>
          </div>
        </div>

        {/* View Mode Tabs Strip */}
        <div className="flex items-center gap-2 border-b border-border-subtle pb-3 overflow-x-auto">
          <button
            onClick={() => setInspectTab('ALL')}
            className={`flex items-center gap-2 px-3.5 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer shrink-0 ${
              inspectTab === 'ALL'
                ? 'bg-bg-elevated text-text-primary border border-border-strong'
                : 'text-text-secondary hover:text-text-primary hover:bg-bg-elevated'
            }`}
          >
            <BarChart3 className="w-3.5 h-3.5" strokeWidth={1.5} />
            <span>Full Overview</span>
          </button>

          <button
            onClick={() => setInspectTab('EQUITY')}
            className={`flex items-center gap-2 px-3.5 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer shrink-0 ${
              inspectTab === 'EQUITY'
                ? 'bg-bg-elevated text-text-primary border border-border-strong'
                : 'text-text-secondary hover:text-text-primary hover:bg-bg-elevated'
            }`}
          >
            <LineChart className="w-3.5 h-3.5" strokeWidth={1.5} />
            <span>Equity Curve</span>
          </button>

          <button
            onClick={() => setInspectTab('CALENDAR')}
            className={`flex items-center gap-2 px-3.5 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer shrink-0 ${
              inspectTab === 'CALENDAR'
                ? 'bg-bg-elevated text-text-primary border border-border-strong'
                : 'text-text-secondary hover:text-text-primary hover:bg-bg-elevated'
            }`}
          >
            <CalendarIcon className="w-3.5 h-3.5" strokeWidth={1.5} />
            <span>P&L Calendar</span>
          </button>

          <button
            onClick={() => setInspectTab('TRADES')}
            className={`flex items-center gap-2 px-3.5 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer shrink-0 ${
              inspectTab === 'TRADES'
                ? 'bg-bg-elevated text-text-primary border border-border-strong'
                : 'text-text-secondary hover:text-text-primary hover:bg-bg-elevated'
            }`}
          >
            <ListOrdered className="w-3.5 h-3.5" strokeWidth={1.5} />
            <span>Trades ({inspectingTrades.length})</span>
          </button>
        </div>

        {/* View Mode Content */}
        {inspectTab === 'ALL' && (
          <div className="space-y-6">
            <EquityCurve
              account={currentInspectingAccount}
              trades={inspectingTrades}
              selectedDateStr={inspectDateStr}
            />

            <CalendarHeatmap
              trades={inspectingTrades}
              onSelectDay={setInspectDateStr}
              selectedDateStr={inspectDateStr}
            />

            <TradingPerformanceSummary trades={inspectingTrades} />

            {inspectDateStr && (
              <div className="flex items-center justify-between p-3 bg-bg-elevated border border-border-strong rounded-lg">
                <span className="text-xs font-medium text-text-secondary">
                  Showing trades for <span className="font-mono font-bold text-text-primary">{inspectDateStr}</span> ({displayedInspectTrades.length} trades)
                </span>
                <button
                  onClick={() => setInspectDateStr(null)}
                  className="text-xs text-text-secondary hover:text-text-primary underline cursor-pointer"
                >
                  Clear Date Filter
                </button>
              </div>
            )}

            <TradeTable
              trades={displayedInspectTrades}
              onDeleteTrade={onDeleteTrade || (() => {})}
              onEditTrade={onEditTrade}
              onOpenNewTrade={onOpenNewTrade ? () => onOpenNewTrade(currentInspectingAccount.id) : undefined}
            />
          </div>
        )}

        {inspectTab === 'EQUITY' && (
          <div className="space-y-4">
            <EquityCurve
              account={currentInspectingAccount}
              trades={inspectingTrades}
              selectedDateStr={inspectDateStr}
            />
          </div>
        )}

        {inspectTab === 'CALENDAR' && (
          <div className="space-y-4">
            <CalendarHeatmap
              trades={inspectingTrades}
              onSelectDay={setInspectDateStr}
              selectedDateStr={inspectDateStr}
            />

            <TradingPerformanceSummary trades={inspectingTrades} />

            {inspectDateStr && (
              <div className="pt-2 space-y-3">
                <div className="flex items-center justify-between p-3 bg-bg-elevated border border-border-strong rounded-lg">
                  <span className="text-xs font-medium text-text-secondary">
                    Trades on <span className="font-mono font-bold text-text-primary">{inspectDateStr}</span> ({displayedInspectTrades.length})
                  </span>
                  <button
                    onClick={() => setInspectDateStr(null)}
                    className="text-xs text-text-secondary hover:text-text-primary underline cursor-pointer"
                  >
                    Clear Date Filter
                  </button>
                </div>
                <TradeTable
                  trades={displayedInspectTrades}
                  onDeleteTrade={onDeleteTrade || (() => {})}
                  onEditTrade={onEditTrade}
                  onOpenNewTrade={onOpenNewTrade ? () => onOpenNewTrade(currentInspectingAccount.id) : undefined}
                />
              </div>
            )}
          </div>
        )}

        {inspectTab === 'TRADES' && (
          <div className="space-y-4">
            <TradeTable
              trades={inspectingTrades}
              onDeleteTrade={onDeleteTrade || (() => {})}
              onEditTrade={onEditTrade}
              onOpenNewTrade={onOpenNewTrade ? () => onOpenNewTrade(currentInspectingAccount.id) : undefined}
            />
          </div>
        )}

        {/* Edit/Add Account Modal */}
        {renderAccountModal()}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* 1. Top Greeting Card (Inspired by reference layout) */}
      <div className="bg-bg-surface border border-border-subtle rounded-lg p-6">
        <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-xl sm:text-2xl font-heading font-bold text-text-primary tracking-tight">
              Hey, {traderName}
            </h2>
            <p className="text-xs text-text-secondary mt-0.5">
              Your trading account and portfolio overview
            </p>
          </div>

          {/* Primary Action Button */}
          <button
            onClick={openAddModal}
            className="bg-accent hover:opacity-90 active:opacity-80 text-accent-foreground font-bold text-xs uppercase tracking-[0.06em] py-2.5 px-5 rounded-md flex items-center justify-center gap-2 cursor-pointer transition-opacity shrink-0"
          >
            <Plus className="w-4 h-4 stroke-[2.5]" />
            <span>Add Trading Account</span>
          </button>
        </div>
      </div>

      {/* 2. Filter Bar & View Mode Toggle */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap items-center gap-1 rounded-lg border border-border-subtle bg-bg-surface p-1">
            {([
              ['ALL', 'All'],
              ['ACTIVE', 'Active'],
              ['FUNDED', 'Funded'],
              ['EVALUATIONS', 'Evaluations'],
              ['ARCHIVED', 'Archived'],
            ] as const).map(([value, label]) => (
              <button
                key={value}
                type="button"
                onClick={() => setAccountFilter(value)}
                aria-pressed={accountFilter === value}
                className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors ${
                  accountFilter === value
                    ? 'bg-bg-elevated text-text-primary'
                    : 'text-text-secondary hover:bg-bg-elevated hover:text-text-primary'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {/* Type Filter */}
          <div className="relative">
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className="appearance-none bg-bg-surface border border-border-subtle hover:border-border-strong text-xs font-medium text-text-secondary rounded-md pl-3 pr-8 py-2 cursor-pointer outline-none transition-colors"
            >
              <option value="ALL">All Types</option>
              <option value="PROP_CHALLENGE">Prop Challenge</option>
              <option value="PROP_FUNDED">Funded / Master</option>
              <option value="LIVE_BROKER">Live Broker</option>
              <option value="DEMO">Demo</option>
            </select>
            <ChevronDown className="w-3.5 h-3.5 absolute right-2.5 top-1/2 -translate-y-1/2 text-text-muted pointer-events-none" />
          </div>

          {/* Phase Filter */}
          <div className="relative">
            <select
              value={phaseFilter}
              onChange={(e) => setPhaseFilter(e.target.value)}
              className="appearance-none bg-bg-surface border border-border-subtle hover:border-border-strong text-xs font-medium text-text-secondary rounded-md pl-3 pr-8 py-2 cursor-pointer outline-none transition-colors"
            >
              <option value="ALL">All Phases</option>
              <option value="Phase 1">Phase 1</option>
              <option value="Phase 2">Phase 2</option>
              <option value="Master / Funded">Master / Funded</option>
              <option value="Live">Live</option>
              <option value="Standard">Standard</option>
            </select>
            <ChevronDown className="w-3.5 h-3.5 absolute right-2.5 top-1/2 -translate-y-1/2 text-text-muted pointer-events-none" />
          </div>
        </div>

        {/* Right: Quick actions + View Switcher */}
        <div className="flex items-center gap-2">
          <button
            onClick={onOpenImportModal}
            className="flex items-center gap-1.5 bg-bg-surface hover:bg-bg-elevated border border-border-subtle hover:border-border-strong text-text-primary text-xs font-medium px-3 py-1.5 rounded-md transition-colors cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5 text-text-secondary" strokeWidth={1.5} />
            <span className="hidden sm:inline">Import CSV</span>
          </button>

          <button
            onClick={onOpenSyncModal}
            className="flex items-center gap-1.5 bg-bg-surface hover:bg-bg-elevated border border-border-subtle hover:border-border-strong text-text-primary text-xs font-medium px-3 py-1.5 rounded-md transition-colors cursor-pointer"
          >
            <Zap className="w-3.5 h-3.5 text-text-secondary" strokeWidth={1.5} />
            <span className="hidden sm:inline">EA Sync</span>
          </button>

          {/* List vs Grid View Toggle */}
          <div className="flex items-center bg-bg-surface border border-border-subtle rounded-md p-0.5">
            <button
              onClick={() => setViewMode('grid')}
              className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                viewMode === 'grid'
                  ? 'bg-bg-elevated text-text-primary border border-border-strong'
                  : 'text-text-secondary hover:text-text-primary'
              }`}
              title="Card Grid View"
            >
              <LayoutGrid className="w-4 h-4" strokeWidth={1.5} />
            </button>
            <button
              onClick={() => setViewMode('list')}
              className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                viewMode === 'list'
                  ? 'bg-bg-elevated text-text-primary border border-border-strong'
                  : 'text-text-secondary hover:text-text-primary'
              }`}
              title="List View"
            >
              <List className="w-4 h-4" strokeWidth={1.5} />
            </button>
          </div>
        </div>
      </div>

      {/* 3. Account Items Display */}
      {filteredAccounts.length === 0 ? (
        <div className="bg-bg-surface border border-dashed border-border-subtle rounded-lg p-10 text-center space-y-3">
          <div className="w-12 h-12 rounded-lg bg-bg-elevated border border-border-subtle flex items-center justify-center text-text-secondary mx-auto">
            <Wallet className="w-6 h-6" strokeWidth={1.5} />
          </div>
          <h3 className="text-sm font-semibold text-text-primary">
            {accounts.length === 0 ? 'No Trading Accounts Connected' : 'No Accounts Match Filters'}
          </h3>
          <p className="text-xs text-text-secondary max-w-sm mx-auto">
            {accounts.length === 0
              ? 'Connect your prop firm challenge, funded account, or broker account to start journal execution tracking.'
              : 'Try clearing your filters to see registered accounts.'}
          </p>
          {accounts.length === 0 && (
            <div className="pt-2">
              <button
                onClick={openAddModal}
                className="inline-flex items-center gap-1.5 bg-accent hover:opacity-90 text-accent-foreground text-xs font-semibold px-4 py-2 rounded-md transition-opacity cursor-pointer"
              >
                <Plus className="w-4 h-4" strokeWidth={2} />
                <span>Add Your First Account</span>
              </button>
            </div>
          )}
        </div>
      ) : viewMode === 'list' ? (
        /* List View (Inspired by reference screenshot) */
        <div className="space-y-2.5">
          {inactiveAccounts.length > 0 && accountFilter !== 'ARCHIVED' && (
            <button
              type="button"
              onClick={() => setShowInactiveAccounts((visible) => !visible)}
              className="w-full rounded-md border border-border-subtle bg-bg-surface px-3 py-2 text-left text-xs text-text-secondary hover:text-text-primary"
            >
              {showInactiveAccounts ? 'Hide' : 'Show'} {inactiveAccounts.length} archived / breached accounts
            </button>
          )}
          {displayedAccounts.map((acc, index) => {
            const isSelected = acc.id === selectedAccountId;
            const accountPnl = acc.currentBalance - acc.initialBalance;
            const pnlPct = acc.initialBalance > 0 ? (accountPnl / acc.initialBalance) * 100 : 0;
            const accountTrades = trades.filter((t) => t.accountId === acc.id);
            const isMenuOpen = activeMenuId === acc.id;
            const firm = getAccountFirm(acc);
            const isFirstInFirm = index === 0 || getAccountFirm(displayedAccounts[index - 1]) !== firm;

            return (
              <React.Fragment key={acc.id}>
              {isFirstInFirm && (
                <div className="pt-3 first:pt-0">
                  <h3 className="text-[11px] font-medium uppercase tracking-[0.06em] text-text-muted">{firm}</h3>
                  <p className="mt-0.5 text-[10px] text-text-muted font-mono tabular-nums">{displayedAccounts.filter((item) => getAccountFirm(item) === firm).length} accounts</p>
                </div>
              )}
              <div
                onClick={() => handleAccountClick(acc.id)}
                className={`group bg-bg-elevated hover:bg-bg-elevated border rounded-lg p-3.5 sm:p-4 transition-all flex items-center justify-between gap-4 cursor-pointer relative ${
                  isSelected ? 'border-border-strong bg-bg-elevated' : 'border-border-subtle hover:border-border-subtle'
                }`}
              >
                {/* Left: Icon & Account Details */}
                <div className="flex items-center gap-3.5 min-w-0">
                  {getAccountIcon(acc)}

                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-bold text-text-primary font-mono text-sm tracking-tight">
                        #{acc.accountNumber || acc.id.slice(-6)}
                      </span>
                      <span className="text-xs text-text-secondary font-medium">
                        {getAccountStageLabel(getAccountStage(acc))}
                      </span>
                      <span className="text-[10px] text-text-secondary bg-bg-elevated border border-border-subtle px-1.5 py-0.2 rounded font-mono">
                        {acc.broker}
                      </span>
                      {metaApiEnabled && acc.metaapiAccountId && (
                        <>
                          <span className="inline-flex items-center gap-1 rounded border border-border-strong bg-bg-elevated px-1.5 py-0.5 text-[10px] font-medium text-text-secondary">
                            <Cloud className="h-3 w-3" />
                            Cloud Sync
                          </span>
                          <span
                            title={`Last synced: ${getShortSyncTimestamp(acc.lastSyncedAt)}`}
                            className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[10px] font-medium ${getMetaApiStateClass(acc.metaapiState)}`}
                          >
                            {acc.metaapiState || 'UNDEPLOYED'}
                          </span>
                          <span className="text-[10px] text-text-secondary font-mono tabular-nums">
                            {getShortSyncTimestamp(acc.lastSyncedAt)}
                          </span>
                        </>
                      )}
                      {isSelected && (
                        <span className="text-[10px] text-text-secondary bg-bg-elevated border border-border-strong px-1.5 py-0.2 rounded font-medium">
                          Active Workspace
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-2 mt-1 text-xs font-mono">
                      <span className="font-semibold text-text-primary">
                        ${acc.currentBalance.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                      </span>
                      <span className="text-text-muted">·</span>
                      <span
                        className={`font-semibold tabular-nums ${
                          pnlPct >= 0 ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {pnlPct >= 0 ? '+' : ''}{pnlPct.toFixed(1)}%
                      </span>
                      <span className="text-text-muted text-[11px] hidden sm:inline">
                        ({accountTrades.length} trades)
                      </span>
                    </div>
                  </div>
                </div>

                {/* Right: Status Pill & Dropdown Action */}
                <div className="flex items-center gap-2.5 shrink-0" onClick={(e) => e.stopPropagation()}>
                  {getStatusBadge(acc)}

                  <button
                    onClick={() => handleAccountClick(acc.id)}
                    className="hidden sm:flex items-center gap-1 text-[11px] font-medium text-text-secondary hover:text-text-primary bg-bg-elevated hover:bg-bg-elevated hover:border-border-strong border border-border-subtle px-2.5 py-1 rounded-md transition-all cursor-pointer group/btn"
                    title="View Account Details & Equity Curve"
                  >
                    <span>Analyze</span>
                    <ArrowUpRight className="w-3 h-3 text-text-secondary group-hover/btn:text-text-primary transition-colors" />
                  </button>

                  <div className="relative">
                    <button
                      onClick={() => setActiveMenuId(isMenuOpen ? null : acc.id)}
                      className="p-1.5 rounded-md text-text-secondary hover:text-text-primary hover:bg-bg-elevated transition-colors cursor-pointer"
                      title="Account Options"
                    >
                      <MoreVertical className="w-4 h-4" strokeWidth={1.5} />
                    </button>

                    {/* Context Dropdown Menu */}
                    {isMenuOpen && (
                      <div className="absolute right-0 top-8 z-30 w-48 bg-bg-surface border border-border-subtle rounded-lg py-1 text-xs font-medium animate-in fade-in zoom-in-95 duration-100">
                        <button
                          onClick={() => {
                            handleAccountClick(acc.id);
                            setActiveMenuId(null);
                          }}
                          className="w-full text-left px-3 py-2 text-text-primary hover:bg-bg-elevated flex items-center gap-2 cursor-pointer"
                        >
                          <BarChart3 className="w-3.5 h-3.5 text-text-secondary" />
                          <span>View Analysis & Charts</span>
                        </button>
                        <button
                          onClick={() => openEditModal(acc)}
                          className="w-full text-left px-3 py-2 text-text-primary hover:bg-bg-elevated flex items-center gap-2 cursor-pointer"
                        >
                          <Edit2 className="w-3.5 h-3.5 text-text-secondary" />
                          <span>Edit Details</span>
                        </button>
                        <button
                          onClick={() => {
                            onSelectAccount(acc.id);
                            onOpenSyncModal();
                            setActiveMenuId(null);
                          }}
                          className="w-full text-left px-3 py-2 text-text-primary hover:bg-bg-elevated flex items-center gap-2 cursor-pointer"
                        >
                          <Zap className="w-3.5 h-3.5 text-text-secondary" />
                          <span>Webhook Sync</span>
                        </button>
                        {onDeleteAccount && (
                          <button
                            onClick={() => {
                              if (confirm(`Delete account "${acc.name}"? This removes the account and its trades.`)) {
                                onDeleteAccount(acc.id);
                              }
                              setActiveMenuId(null);
                            }}
                            className="w-full text-left px-3 py-2 text-rose-400 hover:bg-rose-500/10 flex items-center gap-2 cursor-pointer border-t border-border-subtle"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Delete Account</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>
              </React.Fragment>
            );
          })}
        </div>
      ) : (
        /* Grid Card View (Detailed with equity sparklines) */
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {inactiveAccounts.length > 0 && accountFilter !== 'ARCHIVED' && (
            <button
              type="button"
              onClick={() => setShowInactiveAccounts((visible) => !visible)}
              className="col-span-full w-full rounded-md border border-border-subtle bg-bg-surface px-3 py-2 text-left text-xs text-text-secondary hover:text-text-primary"
            >
              {showInactiveAccounts ? 'Hide' : 'Show'} {inactiveAccounts.length} archived / breached accounts
            </button>
          )}
          {displayedAccounts.map((acc, index) => {
            const isSelected = acc.id === selectedAccountId;
            const accountPnl = acc.currentBalance - acc.initialBalance;
            const pnlPct = acc.initialBalance > 0 ? (accountPnl / acc.initialBalance) * 100 : 0;
            const accountTrades = trades.filter((t) => t.accountId === acc.id);
            const firm = getAccountFirm(acc);
            const isFirstInFirm = index === 0 || getAccountFirm(displayedAccounts[index - 1]) !== firm;

            return (
              <React.Fragment key={acc.id}>
              {isFirstInFirm && (
                <div className="col-span-full pt-3 first:pt-0">
                  <h3 className="text-[11px] font-medium uppercase tracking-[0.06em] text-text-muted">{firm}</h3>
                  <p className="mt-0.5 text-[10px] text-text-muted font-mono tabular-nums">{displayedAccounts.filter((item) => getAccountFirm(item) === firm).length} accounts</p>
                </div>
              )}
              <div
                onClick={() => handleAccountClick(acc.id)}
                className={`group bg-bg-elevated hover:bg-bg-elevated border rounded-lg p-5 transition-all relative cursor-pointer ${
                  isSelected ? 'border-border-strong bg-bg-elevated' : 'border-border-subtle hover:border-border-subtle'
                }`}
              >
                {/* Top Row */}
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    {getAccountIcon(acc)}
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="text-base font-semibold text-text-primary tracking-tight">{acc.name}</h3>
                        <span className="text-[10px] font-mono px-1.5 py-0.2 rounded text-text-secondary bg-bg-elevated border border-border-subtle">
                          {acc.broker}
                        </span>
                      </div>
                      <p className="text-xs text-text-secondary font-mono mt-0.5">
                        #{acc.accountNumber} · {getAccountStageLabel(getAccountStage(acc))} · {acc.currency}
                      </p>
                      {metaApiEnabled && acc.metaapiAccountId && (
                        <div className="mt-1 flex flex-wrap items-center gap-1.5">
                          <span className="inline-flex items-center gap-1 rounded border border-border-strong bg-bg-elevated px-1.5 py-0.5 text-[10px] font-medium text-text-secondary">
                            <Cloud className="h-3 w-3" />
                            Cloud Sync
                          </span>
                          <span
                            title={`Last synced: ${getShortSyncTimestamp(acc.lastSyncedAt)}`}
                            className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[10px] font-medium ${getMetaApiStateClass(acc.metaapiState)}`}
                          >
                            {acc.metaapiState || 'UNDEPLOYED'}
                          </span>
                          <span className="text-[10px] text-text-secondary font-mono tabular-nums">
                            {getShortSyncTimestamp(acc.lastSyncedAt)}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    {getStatusBadge(acc)}
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        openEditModal(acc);
                      }}
                      className="p-1 hover:bg-bg-elevated rounded text-text-secondary hover:text-text-primary transition-colors cursor-pointer"
                      title="Edit Account"
                    >
                      <Edit2 className="w-3.5 h-3.5" strokeWidth={1.5} />
                    </button>
                  </div>
                </div>

                {/* Financial Metrics */}
                <div className="grid grid-cols-2 gap-3 my-4 p-3 bg-bg-surface border border-border-subtle rounded-lg">
                  <div>
                    <span className="text-[11px] uppercase tracking-[0.06em] font-medium text-text-muted block mb-0.5">
                      Current Balance
                    </span>
                    <span className="text-lg font-bold font-mono text-text-primary tabular-nums">
                      ${acc.currentBalance.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                    </span>
                    <span className="text-[10px] text-text-muted block font-mono">
                      Initial: ${acc.initialBalance.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                    </span>
                  </div>

                  <div>
                    <span className="text-[11px] uppercase tracking-[0.06em] font-medium text-text-muted block mb-0.5">
                      Net P&L / Return
                    </span>
                    <span
                      className={`text-lg font-bold font-mono tabular-nums ${
                        accountPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {accountPnl >= 0 ? '+' : ''}${accountPnl.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                    </span>
                    <span
                      className={`text-[10px] block font-mono font-medium ${
                        pnlPct >= 0 ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {pnlPct >= 0 ? '+' : ''}{pnlPct.toFixed(2)}%
                    </span>
                  </div>
                </div>

                {/* Sparkline */}
                {renderSparkline(acc, accountTrades)}

                {/* Action Buttons */}
                <div className="flex items-center justify-between pt-3.5 mt-1 border-t border-border-subtle">
                  <span className="text-xs text-text-secondary font-mono">
                    {accountTrades.length} trades recorded
                  </span>

                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      handleAccountClick(acc.id);
                    }}
                    className={`flex items-center gap-1.5 text-xs font-medium px-3.5 py-1.5 rounded-md transition-colors cursor-pointer ${
                      isSelected
                        ? 'text-text-secondary bg-bg-elevated hover:bg-bg-elevated border border-border-strong'
                        : 'text-text-primary bg-bg-elevated hover:bg-bg-elevated active:bg-bg-elevated'
                    }`}
                  >
                    <span>{isSelected ? 'View Analysis' : 'Analyze Account'}</span>
                    <ArrowUpRight className="w-3.5 h-3.5" strokeWidth={1.5} />
                  </button>
                </div>
              </div>
              </React.Fragment>
            );
          })}
        </div>
      )}

      {/* Account Create / Edit Modal */}
      {renderAccountModal()}
    </div>
  );
};
