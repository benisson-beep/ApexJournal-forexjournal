'use client';

import React from 'react';
import Link from 'next/link';
import Image from 'next/image';
import {
  LayoutDashboard,
  ListFilter,
  CalendarDays,
  Brain,
  User,
  X,
  Wallet,
  PanelLeft,
  Newspaper,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { TradingAccount } from '../../types/trade';

export type DashboardTab = 'OVERVIEW' | 'LOG' | 'CALENDAR' | 'NEWS' | 'PSYCHOLOGY' | 'ACCOUNTS' | 'PROFILE' | 'SETTINGS';

interface SidebarProps {
  activeTab: DashboardTab;
  onSelectTab: (tab: DashboardTab) => void;
  isCollapsed: boolean;
  onToggleCollapse: () => void;
  isMobileOpen: boolean;
  onCloseMobile: () => void;
  onOpenSyncModal: () => void;
  tradeCount?: number;
  accounts?: TradingAccount[];
  selectedAccountId?: string;
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  onSelectTab,
  isCollapsed,
  onToggleCollapse,
  isMobileOpen,
  onCloseMobile,
  onOpenSyncModal,
  tradeCount = 0,
  accounts = [],
  selectedAccountId,
}) => {
  const { user } = useAuth();
  const [localAvatar, setLocalAvatar] = React.useState<string>('');
  const [localName, setLocalName] = React.useState<string>('');
  const [imgError, setImgError] = React.useState(false);

  React.useEffect(() => {
    const timer = setTimeout(() => {
      const savedAvatar = localStorage.getItem('apex_profile_avatar');
      if (savedAvatar) setLocalAvatar(savedAvatar);
      const savedName = localStorage.getItem('apex_profile_name');
      if (savedName) setLocalName(savedName);
    }, 0);

    const handleProfileUpdate = () => {
      const updatedAvatar = localStorage.getItem('apex_profile_avatar');
      if (updatedAvatar) setLocalAvatar(updatedAvatar);
      const updatedName = localStorage.getItem('apex_profile_name');
      if (updatedName) setLocalName(updatedName);
      setImgError(false);
    };

    window.addEventListener('storage', handleProfileUpdate);
    window.addEventListener('apex_profile_updated', handleProfileUpdate);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('storage', handleProfileUpdate);
      window.removeEventListener('apex_profile_updated', handleProfileUpdate);
    };
  }, []);

  const avatarUrl =
    user?.user_metadata?.avatar_url ||
    user?.user_metadata?.picture ||
    localAvatar ||
    '';

  const displayName = (
    localName.trim() ||
    (typeof user?.user_metadata?.full_name === 'string' && user.user_metadata.full_name.trim()) ||
    (typeof user?.user_metadata?.name === 'string' && user.user_metadata.name.trim()) ||
    user?.email?.split('@')[0]?.trim() ||
    'Trader'
  ).trim();

  const initials = displayName.charAt(0).toUpperCase() || 'TR';

  const navGroups = [
    {
      label: 'Workspace',
      items: [
        {
          id: 'OVERVIEW' as DashboardTab,
          label: 'Dashboard',
          icon: LayoutDashboard,
          badge: null,
        },
        {
          id: 'LOG' as DashboardTab,
          label: 'Trade Journal',
          icon: ListFilter,
          badge: tradeCount > 0 ? tradeCount.toString() : null,
        },
        {
          id: 'ACCOUNTS' as DashboardTab,
          label: 'Accounts',
          icon: Wallet,
          badge: accounts.length > 0 ? accounts.length.toString() : null,
        },
        {
          id: 'CALENDAR' as DashboardTab,
          label: 'P&L Calendar',
          icon: CalendarDays,
          badge: null,
        },
      ],
    },
    {
      label: 'Insights',
      items: [
        {
          id: 'NEWS' as DashboardTab,
          label: 'Economic Calendar',
          icon: Newspaper,
          badge: null,
        },
        {
          id: 'PSYCHOLOGY' as DashboardTab,
          label: 'Edge & Psychology',
          icon: Brain,
          badge: null,
        },
      ],
    },
  ];

  const accountItems = [
    {
      id: 'PROFILE' as DashboardTab,
      label: 'Trader Profile',
      icon: User,
      badge: null,
    },
  ];

  const handleItemClick = (id: DashboardTab) => {
    onSelectTab(id);
    if (isMobileOpen) {
      onCloseMobile();
    }
  };

  const sidebarContent = (
    <div className="h-full flex flex-col justify-between select-none">
      {/* Top section: Wordmark Logo, Expand/Collapse Toggle & Nav Items */}
      <div className="space-y-4">
        {/* Brand Header with Typographic Wordmark */}
        <div className={`flex items-center ${isCollapsed ? 'justify-center' : 'justify-between'} px-4 py-4`}>
          <Link
            href="/"
            className="group cursor-pointer block"
            title="ApexJournal Home"
          >
            {isCollapsed ? (
              <span className="font-heading font-bold text-slate-100 text-base tracking-tight">
                A<span className="text-red-500">J</span>
              </span>
            ) : (
              <div>
                <span className="font-heading font-bold text-slate-100 text-base tracking-tight">
                  Apex<span className="text-red-500 font-semibold">Journal</span>
                </span>
                <p className="text-[10px] text-slate-500 font-medium tracking-wide mt-0.5">
                  Institutional Terminal
                </p>
              </div>
            )}
          </Link>

          {/* Desktop Expand / Collapse Button directly in top row */}
          <button
            onClick={onToggleCollapse}
          className="hidden md:flex p-1.5 rounded-md text-text-secondary hover:text-text-primary hover:bg-bg-elevated transition-colors cursor-pointer"
            title={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-label={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            <PanelLeft className="w-4 h-4" strokeWidth={1.5} />
          </button>

          {/* Close button on mobile */}
          <button
            onClick={onCloseMobile}
            className="md:hidden p-1.5 rounded-md text-text-secondary hover:text-text-primary hover:bg-bg-elevated cursor-pointer"
            aria-label="Close sidebar"
          >
            <X className="w-5 h-5" strokeWidth={1.5} />
          </button>
        </div>

        {navGroups.map((group) => (
          <div key={group.label} className="px-3 space-y-1 pt-2">
            {!isCollapsed && (
              <p className="text-[11px] font-medium text-text-muted uppercase tracking-[0.06em] px-2 py-1">
                {group.label}
              </p>
            )}
            {group.items.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => handleItemClick(item.id)}
                  title={item.label}
                  className={`w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-bg-elevated text-text-primary border border-border-strong'
                      : 'text-text-secondary hover:text-text-primary hover:bg-bg-elevated'
                  } ${isCollapsed ? 'justify-center px-0' : ''}`}
                >
                  <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-text-primary' : 'text-text-secondary'}`} strokeWidth={1.5} />
                  {!isCollapsed && <span className="flex-1 text-left truncate">{item.label}</span>}
                </button>
              );
            })}
          </div>
        ))}

        <div className="px-3 space-y-1 pt-2">
          {!isCollapsed && (
            <p className="text-[11px] font-medium text-text-muted uppercase tracking-[0.06em] px-2 py-1">
              Account
            </p>
          )}
          {accountItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => handleItemClick(item.id)}
                title={item.label}
                className={`w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-bg-elevated text-text-primary border border-border-strong'
                    : 'text-text-secondary hover:text-text-primary hover:bg-bg-elevated'
                } ${isCollapsed ? 'justify-center px-0' : ''}`}
              >
                <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-text-primary' : 'text-text-secondary'}`} strokeWidth={1.5} />
                {!isCollapsed && <span className="flex-1 text-left truncate">{item.label}</span>}
              </button>
            );
          })}
        </div>

        {/* Webhook Status: Small text with dot indicator */}
        <div className="px-3 pt-2">
          <button
            onClick={() => {
              onOpenSyncModal();
              if (isMobileOpen) onCloseMobile();
            }}
            title="MT4/MT5 Webhook Sync"
            className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded-md text-xs bg-bg-surface border border-border-subtle hover:bg-bg-elevated hover:border-border-strong transition-colors cursor-pointer ${
              isCollapsed ? 'justify-center px-0' : ''
            }`}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                accounts.find((a) => a.id === selectedAccountId)?.syncEnabled ? 'bg-text-muted' : 'bg-text-muted/60'
              }`}
            />
            {!isCollapsed && (
              <div className="flex-1 text-left flex items-center justify-between">
                <span className="text-[11px] font-medium text-text-secondary">EA Webhook</span>
                <span className="text-[10px] text-text-muted font-mono">
                  {accounts.find((a) => a.id === selectedAccountId)?.syncEnabled ? 'Active' : 'Offline'}
                </span>
              </div>
            )}
          </button>
        </div>
      </div>

      {/* Bottom section: User Profile Card */}
      <div className="p-3 border-t border-border-subtle">
        {/* User Identity - Profile picture and names only */}
        {isCollapsed ? (
          <button
            type="button"
            onClick={() => handleItemClick('PROFILE')}
            className="w-full flex items-center justify-center py-1 cursor-pointer group"
            title={displayName}
          >
            {avatarUrl && !imgError ? (
              <Image
                src={avatarUrl}
                alt={displayName}
                width={32}
                height={32}
                unoptimized
                referrerPolicy="no-referrer"
                onError={() => setImgError(true)}
                className="w-8 h-8 rounded-full object-cover border border-white/10 group-hover:border-blue-500/50 transition-colors"
              />
            ) : (
              <div className="w-8 h-8 rounded-full bg-blue-500/10 border border-blue-500/30 flex items-center justify-center text-blue-400 font-bold text-xs font-heading group-hover:border-blue-500/60 transition-colors">
                {initials}
              </div>
            )}
          </button>
        ) : (
          <button
            type="button"
            onClick={() => handleItemClick('PROFILE')}
            className="w-full bg-bg-surface hover:bg-bg-elevated border border-border-subtle hover:border-border-strong rounded-md p-2.5 flex items-center gap-2.5 transition-colors text-left cursor-pointer group"
            title={`View profile: ${displayName}`}
          >
            {avatarUrl && !imgError ? (
              <Image
                src={avatarUrl}
                alt={displayName}
                width={32}
                height={32}
                unoptimized
                referrerPolicy="no-referrer"
                onError={() => setImgError(true)}
                className="w-8 h-8 rounded-full object-cover border border-white/10 group-hover:border-blue-500/50 shrink-0 transition-colors"
              />
            ) : (
              <div className="w-8 h-8 rounded-full bg-blue-500/10 border border-blue-500/30 flex items-center justify-center text-blue-400 font-bold text-xs font-heading shrink-0 group-hover:border-blue-500/60 transition-colors">
                {initials}
              </div>
            )}
            <div className="flex-1 min-w-0">
              <span className="text-xs font-medium text-text-primary block truncate font-heading">
                {displayName}
              </span>
            </div>
          </button>
        )}

      </div>
    </div>
  );

  return (
    <>
      {/* Mobile Drawer Overlay */}
      {isMobileOpen && (
        <div
          className="fixed inset-0 bg-black/70 backdrop-blur-sm z-50 md:hidden transition-opacity"
          onClick={onCloseMobile}
        />
      )}

      {/* Mobile Drawer */}
      <aside
        className={`fixed top-0 left-0 bottom-0 w-64 bg-bg-surface border-r border-border-subtle z-50 md:hidden transition-transform duration-300 ease-in-out ${
          isMobileOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {sidebarContent}
      </aside>

      {/* Desktop Sticky Sidebar */}
      <aside
        className={`hidden md:block sticky top-0 h-screen bg-bg-surface border-r border-border-subtle transition-all duration-200 shrink-0 z-30 ${
          isCollapsed ? 'w-16' : 'w-56'
        }`}
      >
        {sidebarContent}
      </aside>
    </>
  );
};
