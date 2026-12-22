'use client';

import React, { useState, useMemo, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Header } from '../../components/dashboard/Header';
import { Sidebar, DashboardTab } from '../../components/dashboard/Sidebar';
import { ProfileView } from '../../components/dashboard/ProfileView';
import { SettingsView } from '../../components/dashboard/SettingsView';
import { AccountsView } from '../../components/dashboard/AccountsView';
import { AccountOverview } from '../../components/dashboard/AccountOverview';
import { TradeTable } from '../../components/dashboard/TradeTable';
import { CalendarHeatmap } from '../../components/dashboard/CalendarHeatmap';
import { TradingPerformanceSummary } from '../../components/dashboard/TradingPerformanceSummary';
import { NewsCalendarView } from '../../components/dashboard/NewsCalendarView';
import { PsychologyAnalytics } from '../../components/dashboard/PsychologyAnalytics';
import { NewTradeModal } from '../../components/dashboard/NewTradeModal';
import { SyncModal } from '../../components/dashboard/SyncModal';
import { ImportStatementModal } from '../../components/dashboard/ImportStatementModal';
import { INITIAL_ACCOUNTS, INITIAL_TRADES } from '../../lib/sample-data';
import { calculateAccountStats } from '../../lib/forex-math';
import { getTradeDateStr } from '../../lib/analytics-math';
import { normalizeAccountStatus } from '../../lib/account-utils';
import { useUserTimezone } from '../../lib/timezone';
import { Trade, TradingAccount } from '../../types/trade';
import { Wallet } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import {
  fetchAccountsFromSupabase,
  fetchTradesFromSupabase,
  saveAccountToSupabase,
  deleteAccountFromSupabase,
  saveTradeToSupabase,
  saveTradesBatchToSupabase,
  deleteTradeFromSupabase,
  updateAccountBalanceInSupabase,
} from '../../lib/supabase';

export default function DashboardPage() {
  const router = useRouter();
  const { user, isLoading: authLoading } = useAuth();
  const userTimezone = useUserTimezone();

  const [accounts, setAccounts] = useState<TradingAccount[]>(INITIAL_ACCOUNTS);
  const [selectedAccountId, setSelectedAccountId] = useState<string>('');
  const [selectedOverviewAccountId, setSelectedOverviewAccountId] = useState<string>('all');
  const [trades, setTrades] = useState<Trade[]>(INITIAL_TRADES);
  const [activeTab, setActiveTab] = useState<DashboardTab>('OVERVIEW');
  const [calendarAccountId, setCalendarAccountId] = useState<string>('ALL');
  const [selectedDateStr, setSelectedDateStr] = useState<string | null>(null);
  const [hydratedUserId, setHydratedUserId] = useState<string | null>(null);
  const [syncWarning, setSyncWarning] = useState<string | null>(null);
  const [syncRetryCount, setSyncRetryCount] = useState<number>(0);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);

  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState<boolean>(false);
  const [isMobileNavOpen, setIsMobileNavOpen] = useState<boolean>(false);

  const [isModalOpen, setIsModalOpen] = useState<boolean>(false);
  const [editingTrade, setEditingTrade] = useState<Trade | null>(null);
  const [initialTradeNotes, setInitialTradeNotes] = useState<string>('');
  const [isSyncModalOpen, setIsSyncModalOpen] = useState<boolean>(false);
  const [isImportModalOpen, setIsImportModalOpen] = useState<boolean>(false);

  // User-scoped cache keys
  const storageSuffix = user?.id ? `_${user.id}` : '';
  const accountsStorageKey = `apex_accounts${storageSuffix}`;
  const tradesStorageKey = `apex_trades${storageSuffix}`;

  // Route protection: redirect to login if unauthenticated
  useEffect(() => {
    if (!authLoading && !user) {
      router.replace('/login');
    }
  }, [user, authLoading, router]);

  // Restore accounts and trades for the authenticated user, then sync with Supabase
  useEffect(() => {
    if (!user) return;

    const timer = setTimeout(() => {
      try {
        const savedAccounts = localStorage.getItem(accountsStorageKey);
        if (savedAccounts) {
          const parsed = JSON.parse(savedAccounts);
          if (Array.isArray(parsed)) {
            const validAccounts = parsed.filter(
              (a) =>
                a &&
                a.id !== 'acc-main' &&
                a.name !== 'Primary Account' &&
                a.name !== 'Primary Trading Account' &&
                !a.name?.toLowerCase().includes('fundingpips') &&
                !a.broker?.toLowerCase().includes('fundingpips')
            );
            setAccounts(validAccounts);
            if (validAccounts.length > 0) {
              setSelectedAccountId(validAccounts[0].id);
            } else {
              setSelectedAccountId('');
            }
          } else {
            setAccounts([]);
            setSelectedAccountId('');
          }
        } else {
          setAccounts([]);
          setSelectedAccountId('');
        }

        const savedTrades = localStorage.getItem(tradesStorageKey);
        if (savedTrades) {
          const parsed = JSON.parse(savedTrades);
          if (Array.isArray(parsed)) {
            const validTrades = parsed.filter((t) => t && t.accountId !== 'acc-main');
            setTrades(validTrades);
          }
        } else {
          setTrades([]);
        }
        setHydratedUserId(user.id);
      } catch (err) {
        console.error('Failed to restore journal state from localStorage', err);
      }
    }, 0);
    return () => clearTimeout(timer);
  }, [user, accountsStorageKey, tradesStorageKey]);

  // 2. Fetch from Supabase with strict user scoping
  useEffect(() => {
    if (!user) return;
    let isSubscribed = true;

    async function syncWithSupabase() {
      await Promise.resolve();
      if (!isSubscribed) return;
      setIsSyncing(true);
      try {
        const [accountsResult, tradesResult] = await Promise.all([
          fetchAccountsFromSupabase(user?.id),
          fetchTradesFromSupabase(user?.id),
        ]);

        if (!isSubscribed) return;

        if (accountsResult.error === null) {
          setAccounts(accountsResult.data);
          setSelectedAccountId(accountsResult.data.length > 0 ? accountsResult.data[0].id : '');
        }
        if (tradesResult.error === null) {
          setTrades(tradesResult.data);
        }

        const errors = [
          accountsResult.error && `Accounts: ${accountsResult.error}`,
          tradesResult.error && `Trades: ${tradesResult.error}`,
        ].filter((error): error is string => Boolean(error));
        setSyncWarning(errors.length > 0 ? errors.join(' ') : null);
      } catch (err) {
        console.error('Failed to sync with Supabase:', err);
        if (isSubscribed) {
          const message = err instanceof Error ? err.message : String(err);
          setSyncWarning(message);
        }
      } finally {
        if (isSubscribed) {
          setIsSyncing(false);
        }
      }
    }

    syncWithSupabase();

    return () => {
      isSubscribed = false;
    };
  }, [user, syncRetryCount]);

  // Sync accounts to localStorage cache
  useEffect(() => {
    if (!user || hydratedUserId !== user.id) return;
    try {
      localStorage.setItem(accountsStorageKey, JSON.stringify(accounts));
    } catch (err) {
      console.error('Failed to sync accounts to localStorage', err);
    }
  }, [accounts, hydratedUserId, user, accountsStorageKey]);

  // Sync trades to localStorage cache
  useEffect(() => {
    if (!user || hydratedUserId !== user.id) return;
    try {
      localStorage.setItem(tradesStorageKey, JSON.stringify(trades));
    } catch (err) {
      console.error('Failed to sync trades to localStorage', err);
    }
  }, [trades, hydratedUserId, user, tradesStorageKey]);

  // Filter trades for the selected account
  const accountTrades = useMemo(() => {
    return trades.filter((t) => t.accountId === selectedAccountId);
  }, [trades, selectedAccountId]);

  // Optionally filter by selected calendar date (synchronized with operational timezone)
  const displayedTrades = useMemo(() => {
    if (!selectedDateStr) return accountTrades;
    return accountTrades.filter((t) => getTradeDateStr(t, userTimezone) === selectedDateStr);
  }, [accountTrades, selectedDateStr, userTimezone]);

  const selectedAccount = useMemo(() => {
    return accounts.find((a) => a.id === selectedAccountId) || accounts[0] || null;
  }, [accounts, selectedAccountId]);

  // Specific account stats
  const stats = useMemo(() => {
    return calculateAccountStats(accountTrades, selectedAccount?.initialBalance || 0);
  }, [accountTrades, selectedAccount]);

  const activeAccounts = useMemo(
    () => accounts.filter((account) => {
      const status = normalizeAccountStatus(account.status);
      return status === 'active' || status === 'passed';
    }),
    [accounts]
  );
  const activeAccountIds = useMemo(
    () => new Set(activeAccounts.map((account) => account.id)),
    [activeAccounts]
  );
  const activePortfolioInitialBalance = useMemo(
    () => activeAccounts.reduce((sum, account) => sum + (account.initialBalance || 0), 0),
    [activeAccounts]
  );

  const overviewAccount = useMemo(
    () => accounts.find((account) => account.id === selectedOverviewAccountId) || null,
    [accounts, selectedOverviewAccountId]
  );

  const overviewTrades = useMemo(() => {
    if (!overviewAccount) return trades.filter((trade) => activeAccountIds.has(trade.accountId));
    return trades.filter((trade) => trade.accountId === overviewAccount.id);
  }, [trades, overviewAccount, activeAccountIds]);

  const overviewInitialBalance = overviewAccount?.initialBalance ?? activePortfolioInitialBalance;

  const overviewStats = useMemo(() => {
    return calculateAccountStats(overviewTrades, overviewInitialBalance);
  }, [overviewTrades, overviewInitialBalance]);

  // Trades for P&L Calendar tab (allows filtering by specific account or all accounts)
  const calendarTrades = useMemo(() => {
    if (!calendarAccountId || calendarAccountId === 'ALL') return trades;
    return trades.filter((t) => t.accountId === calendarAccountId);
  }, [trades, calendarAccountId]);

  const displayedCalendarTrades = useMemo(() => {
    if (!selectedDateStr) return calendarTrades;
    return calendarTrades.filter(
      (t) => getTradeDateStr(t, userTimezone) === selectedDateStr
    );
  }, [calendarTrades, selectedDateStr, userTimezone]);

  const handleEditTrade = (trade: Trade) => {
    setEditingTrade(trade);
    if (trade.accountId) {
      setSelectedAccountId(trade.accountId);
    }
    setIsModalOpen(true);
  };

  const handleSaveTrade = async (savedTrade: Trade) => {
    const isExisting = trades.some((t) => t.id === savedTrade.id);
    const oldTrade = isExisting ? trades.find((t) => t.id === savedTrade.id) : null;
    const pnlDelta = isExisting && oldTrade ? savedTrade.netPnl - oldTrade.netPnl : savedTrade.netPnl;

    if (isExisting) {
      setTrades((prev) => prev.map((t) => (t.id === savedTrade.id ? savedTrade : t)));
    } else {
      setTrades((prev) => [savedTrade, ...prev]);
    }

    let updatedBalance: number | undefined;
    setAccounts((prev) =>
      prev.map((acc) => {
        if (acc.id === savedTrade.accountId) {
          updatedBalance = Number((acc.currentBalance + pnlDelta).toFixed(2));
          return {
            ...acc,
            currentBalance: updatedBalance,
          };
        }
        return acc;
      })
    );

    // Persist to Supabase
    try {
      const currentAcc = accounts.find((a) => a.id === savedTrade.accountId);
      if (currentAcc) {
        await saveAccountToSupabase(currentAcc, user?.id);
        if (updatedBalance !== undefined) {
          await updateAccountBalanceInSupabase(savedTrade.accountId, updatedBalance, user?.id);
        }
      }
      await saveTradeToSupabase(savedTrade, user?.id);
    } catch (err) {
      console.error('Error saving trade to Supabase:', err);
    }
  };

  const handleImportTrades = async (importedTrades: Trade[]) => {
    const targetAccountId = importedTrades[0]?.accountId;
    if (!targetAccountId) return;

    setSelectedAccountId(targetAccountId);
    setTrades((prev) => [...importedTrades, ...prev]);

    const totalImportedPnl = importedTrades.reduce((sum, t) => sum + t.netPnl, 0);
    let updatedBalance: number | undefined;

    setAccounts((prev) =>
      prev.map((acc) => {
        if (acc.id === targetAccountId) {
          updatedBalance = Number((acc.currentBalance + totalImportedPnl).toFixed(2));
          return {
            ...acc,
            currentBalance: updatedBalance,
          };
        }
        return acc;
      })
    );

    // Persist to Supabase
    try {
      const currentAcc = accounts.find((a) => a.id === targetAccountId);
      if (currentAcc) {
        await saveAccountToSupabase(currentAcc, user?.id);
        if (updatedBalance !== undefined) {
          await updateAccountBalanceInSupabase(targetAccountId, updatedBalance, user?.id);
        }
      }
      await saveTradesBatchToSupabase(importedTrades, user?.id);
    } catch (err) {
      console.error('Error batch importing trades to Supabase:', err);
    }
  };

  const handleDeleteTrade = async (id: string) => {
    const tradeToDelete = trades.find((t) => t.id === id);
    if (!tradeToDelete) return;

    setTrades((prev) => prev.filter((t) => t.id !== id));

    let updatedBalance: number | undefined;
    setAccounts((prev) =>
      prev.map((acc) => {
        if (acc.id === tradeToDelete.accountId) {
          updatedBalance = Number((acc.currentBalance - tradeToDelete.netPnl).toFixed(2));
          return {
            ...acc,
            currentBalance: updatedBalance,
          };
        }
        return acc;
      })
    );

    // Persist deletion to Supabase
    try {
      await deleteTradeFromSupabase(id, user?.id);
      if (tradeToDelete.accountId && updatedBalance !== undefined) {
        await updateAccountBalanceInSupabase(tradeToDelete.accountId, updatedBalance, user?.id);
      }
    } catch (err) {
      console.error('Error deleting trade from Supabase:', err);
    }
  };

  const handleAddAccount = async (newAccount: TradingAccount) => {
    setAccounts((prev) => [...prev, newAccount]);
    setSelectedAccountId(newAccount.id);
    setActiveTab('OVERVIEW');

    try {
      const ok = await saveAccountToSupabase(newAccount, user?.id);
      if (ok && user?.id) {
        const refreshed = await fetchAccountsFromSupabase(user.id);
        if (refreshed.error) {
          setSyncWarning(`Accounts: ${refreshed.error}`);
          return;
        }
        const created = refreshed.data.find((a) => a.id === newAccount.id);
        if (created) {
          setAccounts((prev) => prev.map((a) => (a.id === newAccount.id ? created : a)));
        }
      }
    } catch (err) {
      console.error('Error saving account to Supabase:', err);
    }
  };

  const handleKeyRotated = (accountId: string, newKey: string) => {
    setAccounts((prev) =>
      prev.map((acc) => (acc.id === accountId ? { ...acc, syncApiKey: newKey } : acc))
    );
  };

  const handleToggleSync = async (accountId: string, enabled: boolean) => {
    const target = accounts.find((a) => a.id === accountId);
    if (!target) return;
    const updatedAccount = { ...target, syncEnabled: enabled };
    setAccounts((prev) =>
      prev.map((acc) => (acc.id === accountId ? updatedAccount : acc))
    );
    try {
      await saveAccountToSupabase(updatedAccount, user?.id);
    } catch (err) {
      console.error('Error updating sync status in Supabase:', err);
    }
  };

  const handleWebhookTradeSynced = (syncedTrade: Trade) => {
    const existing = trades.find((t) => t.id === syncedTrade.id);
    const pnlDelta = existing ? syncedTrade.netPnl - existing.netPnl : syncedTrade.netPnl;

    setTrades((prev) => {
      const exists = prev.some((t) => t.id === syncedTrade.id);
      return exists
        ? prev.map((t) => (t.id === syncedTrade.id ? syncedTrade : t))
        : [syncedTrade, ...prev];
    });

    setAccounts((prev) =>
      prev.map((acc) =>
        acc.id === syncedTrade.accountId
          ? { ...acc, currentBalance: Number((acc.currentBalance + pnlDelta).toFixed(2)) }
          : acc
      )
    );
  };

  const handleCloudSyncComplete = async () => {
    if (!user?.id) return;

    try {
      const [accountsResult, tradesResult] = await Promise.all([
        fetchAccountsFromSupabase(user.id),
        fetchTradesFromSupabase(user.id),
      ]);

      if (accountsResult.error === null) {
        setAccounts(accountsResult.data);
        setSelectedAccountId((current) =>
          accountsResult.data.some((account) => account.id === current)
            ? current
            : accountsResult.data[0]?.id || ''
        );
      }
      if (tradesResult.error === null) {
        setTrades(tradesResult.data);
      }

      const errors = [
        accountsResult.error && `Accounts: ${accountsResult.error}`,
        tradesResult.error && `Trades: ${tradesResult.error}`,
      ].filter((error): error is string => Boolean(error));
      setSyncWarning(errors.length > 0 ? errors.join(' ') : null);
    } catch {
      setSyncWarning('Unable to refresh accounts and trades after MetaApi synchronization.');
    }
  };

  const handleUpdateAccount = async (updatedAccount: TradingAccount) => {
    setAccounts((prev) =>
      prev.map((acc) => (acc.id === updatedAccount.id ? updatedAccount : acc))
    );

    try {
      await saveAccountToSupabase(updatedAccount, user?.id);
    } catch (err) {
      console.error('Error updating account in Supabase:', err);
    }
  };

  const handleDeleteAccount = async (accountIdToDelete: string) => {
    setAccounts((prev) => {
      const remaining = prev.filter((acc) => acc.id !== accountIdToDelete);
      if (selectedAccountId === accountIdToDelete) {
        setSelectedAccountId(remaining.length > 0 ? remaining[0].id : '');
      }
      return remaining;
    });
    setTrades((prev) => prev.filter((t) => t.accountId !== accountIdToDelete));

    try {
      await deleteAccountFromSupabase(accountIdToDelete, user?.id);
    } catch (err) {
      console.error('Error deleting account from Supabase:', err);
    }
  };

  // Show authenticating terminal screen while session is being verified
  if (authLoading || !user) {
    return (
      <div className="min-h-screen bg-[#0D0D0F] flex flex-col items-center justify-center space-y-4 text-slate-300">
        <div className="w-10 h-10 border-2 border-emerald-500/30 border-t-emerald-400 rounded-full animate-spin" />
        <div className="text-center space-y-1">
          <p className="text-sm font-bold tracking-tight text-white font-heading">
            Apex<span className="text-red-500">Journal</span> Terminal
          </p>
          <p className="text-xs text-slate-400 font-mono">
            Verifying institutional credentials...
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#0D0D0F] text-slate-100 flex selection:bg-blue-600/30 selection:text-blue-200">
      {/* Side Navigation Bar */}
      <Sidebar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        isCollapsed={isSidebarCollapsed}
        onToggleCollapse={() => setIsSidebarCollapsed((prev) => !prev)}
        isMobileOpen={isMobileNavOpen}
        onCloseMobile={() => setIsMobileNavOpen(false)}
        onOpenNewTrade={() => setIsModalOpen(true)}
        onOpenSyncModal={() => setIsSyncModalOpen(true)}
        tradeCount={accountTrades.length}
        accounts={accounts}
        selectedAccountId={selectedAccountId}
        onSelectAccount={setSelectedAccountId}
      />

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 overflow-x-hidden">
        {/* Navigation Header with Integrated Tabs & Controls */}
        <Header
          onOpenMobileMenu={() => setIsMobileNavOpen(true)}
          isSidebarCollapsed={isSidebarCollapsed}
          onToggleSidebar={() => setIsSidebarCollapsed((prev) => !prev)}
          activeTab={activeTab}
          onSelectTab={setActiveTab}
          selectedDateStr={selectedDateStr}
          onClearDateFilter={() => setSelectedDateStr(null)}
          onOpenImportModal={() => setIsImportModalOpen(true)}
          accounts={accounts}
          selectedAccountId={overviewAccount?.id ?? 'all'}
          onSelectAccount={setSelectedOverviewAccountId}
          totalTradeCount={trades.filter((trade) => activeAccountIds.has(trade.accountId)).length}
        />

        {/* Main Dashboard Workspace */}
        <main className="flex-1 max-w-[1600px] w-full mx-auto px-4 sm:px-6 py-6 space-y-7">
          {syncWarning && (
            <div
              role="alert"
              className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-amber-500/25 bg-amber-500/[0.06] px-4 py-3"
            >
              <div>
                <p className="text-sm font-semibold text-amber-300">
                  Cloud sync warning: showing cached records
                </p>
                <p className="mt-1 text-xs text-amber-200/75">{syncWarning}</p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSyncWarning(null)}
                  aria-label="Dismiss cloud sync warning"
                  className="rounded-lg px-3 py-1.5 text-xs font-medium text-slate-300 hover:bg-white/[0.06]"
                >
                  Dismiss
                </button>
                <button
                  type="button"
                  onClick={() => setSyncRetryCount((count) => count + 1)}
                  disabled={isSyncing}
                  className="rounded-lg border border-amber-400/30 bg-amber-400/10 px-3 py-1.5 text-xs font-semibold text-amber-200 hover:bg-amber-400/20 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {isSyncing ? 'Retrying...' : 'Retry'}
                </button>
              </div>
            </div>
          )}

          {/* View 1: Performance & Accounts Overview */}
          {activeTab === 'OVERVIEW' && (
            <AccountOverview
              account={selectedAccount}
              accounts={accounts}
              onSelectAccount={setSelectedAccountId}
              stats={overviewStats}
              trades={overviewTrades}
              initialBalance={overviewInitialBalance}
              accountLabel={overviewAccount?.name ?? 'Portfolio Summation (All Accounts)'}
              onViewAllTrades={() => setActiveTab('LOG')}
              onOpenNewTrade={() => setIsModalOpen(true)}
              onOpenSyncModal={() => setIsSyncModalOpen(true)}
              onSelectDate={setSelectedDateStr}
              selectedDateStr={selectedDateStr}
              onNavigateToAccounts={() => setActiveTab('ACCOUNTS')}
            />
          )}

          {/* View: Dedicated Accounts Management View */}
          {activeTab === 'ACCOUNTS' && (
            <AccountsView
              accounts={accounts}
              selectedAccountId={selectedAccountId}
              onSelectAccount={(id) => {
                setSelectedAccountId(id);
              }}
              onNavigateToOverview={(id) => {
                if (id) setSelectedAccountId(id);
                setActiveTab('OVERVIEW');
              }}
              onAddAccount={handleAddAccount}
              onUpdateAccount={handleUpdateAccount}
              onDeleteAccount={handleDeleteAccount}
              trades={trades}
              onOpenSyncModal={() => setIsSyncModalOpen(true)}
              onOpenImportModal={() => setIsImportModalOpen(true)}
              onDeleteTrade={handleDeleteTrade}
              onEditTrade={handleEditTrade}
              onOpenNewTrade={(accountId) => {
                if (accountId) setSelectedAccountId(accountId);
                setIsModalOpen(true);
              }}
            />
          )}

          {/* View 2: Execution Log Table */}
          {activeTab === 'LOG' && (
            <TradeTable
              trades={displayedTrades}
              onDeleteTrade={handleDeleteTrade}
              onEditTrade={handleEditTrade}
              onOpenNewTrade={() => setIsModalOpen(true)}
            />
          )}

          {/* View 3: P&L Calendar Heatmap + Filtered Table below */}
          {activeTab === 'CALENDAR' && (
            <div className="space-y-6">
              {/* Account Selector for P&L Calendar */}
              <div className="bg-[#131317] border border-white/[0.07] rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm">
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-lg bg-blue-500/10 border border-blue-500/20 text-blue-400 flex items-center justify-center shrink-0">
                    <Wallet className="w-4 h-4" strokeWidth={1.5} />
                  </div>
                  <div>
                    <span className="text-xs font-semibold text-slate-200 block font-heading">
                      Account P&L Calendar
                    </span>
                    <span className="text-[11px] text-slate-400">
                      Inspect performance for a specific trading account or view consolidated across all accounts
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <span className="text-xs text-slate-400 font-medium">Account:</span>
                  <select
                    value={calendarAccountId}
                    onChange={(e) => setCalendarAccountId(e.target.value)}
                    className="bg-[#18181E] border border-white/[0.08] hover:border-white/[0.15] text-xs font-medium text-slate-200 rounded-lg px-3 py-1.5 outline-none cursor-pointer transition-colors"
                  >
                    <option value="ALL">All Accounts (Consolidated)</option>
                    {accounts.map((acc) => (
                      <option key={acc.id} value={acc.id}>
                        {acc.name} ({acc.broker} - #{acc.accountNumber})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <CalendarHeatmap
                trades={calendarTrades}
                onSelectDay={setSelectedDateStr}
                selectedDateStr={selectedDateStr}
              />

              <TradingPerformanceSummary trades={calendarTrades} />

              <div>
                <h3 className="text-xs font-bold text-slate-300 uppercase tracking-wider mb-2">
                  {selectedDateStr ? `Trades for ${selectedDateStr}` : 'Account Executions'}
                </h3>
                <TradeTable
                  trades={displayedCalendarTrades}
                  onDeleteTrade={handleDeleteTrade}
                  onEditTrade={handleEditTrade}
                  onOpenNewTrade={() => setIsModalOpen(true)}
                />
              </div>
            </div>
          )}

          {/* View: Forex Factory Economic News Calendar */}
          {activeTab === 'NEWS' && (
            <NewsCalendarView
              onOpenNewTradeWithContext={(contextNotes) => {
                setInitialTradeNotes(contextNotes);
                setIsModalOpen(true);
              }}
            />
          )}

          {/* View 4: Psychology & Edge Analytics */}
          {activeTab === 'PSYCHOLOGY' && (
            <PsychologyAnalytics trades={accountTrades} />
          )}

          {/* View 5: Trader Profile & Playbook */}
          {activeTab === 'PROFILE' && (
            <ProfileView
              account={selectedAccount}
              trades={accountTrades}
              stats={stats}
            />
          )}

          {/* View 6: Platform & Risk Settings */}
          {activeTab === 'SETTINGS' && (
            <SettingsView
              trades={trades}
              onResetSampleData={() => {
                setTrades([]);
                setAccounts([]);
                setSelectedAccountId('');
                if (typeof window !== 'undefined') {
                  localStorage.removeItem(tradesStorageKey);
                  localStorage.removeItem(accountsStorageKey);
                }
              }}
              onClearAllTrades={() => {
                setTrades([]);
                setAccounts((prev) => prev.map((a) => ({ ...a, currentBalance: a.initialBalance })));
                if (typeof window !== 'undefined') {
                  localStorage.setItem(tradesStorageKey, JSON.stringify([]));
                }
              }}
            />
          )}
        </main>
      </div>

      {/* Manual Trade Entry & Edit Modal */}
      <NewTradeModal
        isOpen={isModalOpen}
        accountId={selectedAccountId}
        accounts={accounts}
        onClose={() => {
          setIsModalOpen(false);
          setInitialTradeNotes('');
          setEditingTrade(null);
        }}
        onSaveTrade={handleSaveTrade}
        initialNotes={initialTradeNotes}
        editingTrade={editingTrade}
      />

      {/* MetaTrader Real-Time Sync Modal */}
      <SyncModal
        isOpen={isSyncModalOpen}
        selectedAccount={selectedAccount}
        onClose={() => setIsSyncModalOpen(false)}
        onTradeSynced={handleWebhookTradeSynced}
        onKeyRotated={handleKeyRotated}
        onToggleSync={handleToggleSync}
        onCloudSyncComplete={handleCloudSyncComplete}
      />

      {/* Statement CSV / HTML Importer Modal */}
      {isImportModalOpen && (
        <ImportStatementModal
          isOpen={isImportModalOpen}
          accountId={selectedAccountId}
          accounts={accounts}
          existingTrades={trades}
          onClose={() => setIsImportModalOpen(false)}
          onImportTrades={handleImportTrades}
        />
      )}
    </div>
  );
}
