'use client';

import React from 'react';
import {
  Menu,
  PanelLeftOpen,
  Upload,
  Plus,
} from 'lucide-react';
import { DashboardTab } from './Sidebar';
import { TradingAccount } from '../../types/trade';
import {
  getAccountStage,
  normalizeAccountStatus,
} from '../../lib/account-utils';

interface HeaderProps {
  onOpenMobileMenu?: () => void;
  isSidebarCollapsed?: boolean;
  onToggleSidebar?: () => void;
  activeTab: DashboardTab;
  accounts: TradingAccount[];
  selectedAccountId: string;
  onSelectAccount: (id: string) => void;
  totalTradeCount: number;
  selectedDateStr: string | null;
  onClearDateFilter: () => void;
  onOpenImportModal: () => void;
  onOpenNewTrade?: () => void;
}

const PAGE_TITLES: Record<DashboardTab, string> = {
  OVERVIEW: 'Dashboard Overview',
  ACCOUNTS: 'Trading Accounts',
  LOG: 'Trade Journal',
  CALENDAR: 'P&L Calendar',
  NEWS: 'Economic Calendar',
  PSYCHOLOGY: 'Edge & Psychology',
  PROFILE: 'Trader Profile',
  SETTINGS: 'Settings',
};

export const Header: React.FC<HeaderProps> = ({
  onOpenMobileMenu,
  isSidebarCollapsed,
  onToggleSidebar,
  activeTab,
  accounts,
  selectedAccountId,
  onSelectAccount,
  totalTradeCount,
  selectedDateStr,
  onClearDateFilter,
  onOpenImportModal,
  onOpenNewTrade,
}) => {
  const activeAccounts = accounts.filter((account) => {
    const status = normalizeAccountStatus(account.status);
    return status === 'active' || status === 'passed';
  });
  const fundedAccounts = activeAccounts.filter((account) => getAccountStage(account) === 'funded');
  const evaluationAccounts = activeAccounts.filter((account) => {
    const stage = getAccountStage(account);
    return stage === 'evaluation_1' || stage === 'evaluation_2';
  });
  const otherAccounts = activeAccounts.filter((account) => {
    const stage = getAccountStage(account);
    return stage === 'personal' || stage === 'demo';
  });
  const archivedAccounts = accounts.filter((account) => {
    const status = normalizeAccountStatus(account.status);
    return status === 'archived' || status === 'breached';
  });
  const accountGroups: { label: string; accounts: TradingAccount[] }[] = [
    { label: 'Funded', accounts: fundedAccounts },
    { label: 'Evaluations', accounts: evaluationAccounts },
    { label: 'Other', accounts: otherAccounts },
    { label: 'Archived / Breached', accounts: archivedAccounts },
  ];

  return (
    <header className="bg-bg-surface sticky top-0 z-40 px-4 sm:px-6 py-2.5 border-b border-border-subtle">
      <div className="max-w-[1600px] mx-auto flex items-center justify-between gap-3 min-w-0">
        {/* Left Side: Mobile Menu Button & Desktop Expand Button when collapsed + Page Title */}
        <div className="flex items-center gap-3 shrink-0">
          {onOpenMobileMenu && (
            <button
              onClick={onOpenMobileMenu}
              className="md:hidden p-1.5 -ml-1.5 rounded-md text-text-secondary hover:text-text-primary hover:bg-bg-elevated cursor-pointer transition-colors"
              aria-label="Open navigation menu"
            >
              <Menu className="w-5 h-5" strokeWidth={1.5} />
            </button>
          )}

          {isSidebarCollapsed && onToggleSidebar && (
            <button
              onClick={onToggleSidebar}
              className="hidden md:flex items-center gap-1.5 p-1.5 rounded-md text-text-secondary hover:text-text-primary hover:bg-bg-elevated transition-colors cursor-pointer"
              title="Expand sidebar"
              aria-label="Expand sidebar"
            >
              <PanelLeftOpen className="w-4 h-4" strokeWidth={1.5} />
            </button>
          )}

          <h1 className="text-sm sm:text-base font-bold text-text-primary font-sans tracking-tight">
            {PAGE_TITLES[activeTab] || 'Dashboard'}
          </h1>
        </div>

        {/* Right Side: Date Filter, Account Switcher & Primary Actions */}
        <div className="flex items-center gap-2 shrink-0">
          {selectedDateStr && (
            <div className="text-xs text-text-secondary font-mono flex items-center gap-2 mr-1 bg-bg-surface border border-border-subtle px-2.5 py-1.5 rounded-md">
              <span>
                Filter: <strong className="text-text-primary">{selectedDateStr}</strong>
              </span>
              <button
                onClick={onClearDateFilter}
                className="text-[11px] underline text-text-secondary hover:text-text-primary cursor-pointer"
              >
                Clear
              </button>
            </div>
          )}

          <select
            aria-label="Select dashboard account"
            value={selectedAccountId}
            onChange={(event) => onSelectAccount(event.target.value)}
            className="h-8 max-w-[180px] sm:max-w-[240px] bg-bg-surface hover:bg-bg-elevated border border-border-strong text-text-primary text-xs font-medium px-2.5 py-0 rounded-md transition-colors cursor-pointer"
          >
            <option value="all">All Active Accounts ({totalTradeCount} trades)</option>
            {accountGroups.map(({ label, accounts: groupedAccounts }) => (
              groupedAccounts.length > 0 && (
                <optgroup key={label} label={label}>
                  {groupedAccounts.map((account) => {
                    const balance = (account.accountSize ?? account.initialBalance).toLocaleString('en-US', {
                      maximumFractionDigits: 2,
                    });
                    return (
                      <option key={account.id} value={account.id}>
                        {account.name} · {account.firm || account.broker} · {account.currency} {balance}
                      </option>
                    );
                  })}
                </optgroup>
              )
            ))}
          </select>

          <div className="flex items-center gap-2 border-l border-border-subtle pl-2">
              <button
                onClick={onOpenImportModal}
                className="h-8 flex items-center gap-1.5 bg-bg-surface hover:bg-bg-elevated border border-border-strong text-text-primary text-xs font-medium px-3 rounded-md transition-colors cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5 text-text-secondary" strokeWidth={1.5} />
                <span className="hidden sm:inline">Import CSV</span>
              </button>

              {onOpenNewTrade && (
                <button
                  onClick={onOpenNewTrade}
                  className="h-8 flex items-center gap-1.5 bg-accent hover:opacity-90 active:opacity-80 text-accent-foreground font-semibold text-xs px-3.5 rounded-md transition-opacity cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
                  <span>Log Trade</span>
                </button>
              )}
            </div>
        </div>
      </div>
    </header>
  );
};
