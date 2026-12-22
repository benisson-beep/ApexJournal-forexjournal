'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Calendar,
  Clock,
  AlertTriangle,
  RefreshCw,
  Search,
  Filter,
  Plus,
  Flame,
  Info,
  Folder,
} from 'lucide-react';
import { ForexNewsEvent, NewsCalendarResponse } from '../../types/trade';
import {
  useUserTimezone,
  getDateStrInTimezone,
  getTimeStrInTimezone,
  getTimezoneLabel,
  getTimezoneAbbr,
} from '../../lib/timezone';

interface NewsCalendarViewProps {
  onOpenNewTradeWithContext?: (contextNotes: string) => void;
}

const MAJOR_CURRENCIES = ['USD', 'EUR', 'GBP', 'JPY', 'AUD', 'CAD', 'CHF', 'NZD', 'CNY'];

/**
 * Forex Factory Signature Impact Folder Icon
 * Red = High Impact
 * Orange = Medium Impact
 * Yellow = Low Impact
 * Gray = Non-Economic / Holiday
 *
 * For passed events, the folder is dimmed / desaturated (Forex Factory style)
 */
export const ImpactFolder: React.FC<{
  impact: string;
  size?: 'sm' | 'md' | 'lg';
  showLabel?: boolean;
  isPassed?: boolean;
}> = ({ impact, size = 'md', showLabel = false, isPassed = false }) => {
  const norm = (impact || '').toLowerCase();

  let folderColor = 'fill-text-muted text-text-secondary';
  let labelText = 'Holiday';
  let labelColor = 'text-text-secondary bg-bg-elevated border-border-subtle';
  let title = 'Non-Economic / Holiday';

  if (norm.includes('high') || norm === 'red') {
    folderColor = 'fill-text-muted text-text-secondary';
    labelText = 'High';
    labelColor = isPassed
      ? 'text-text-muted bg-bg-elevated border-border-subtle'
      : 'text-rose-300 bg-rose-500/10 border-rose-500/20';
    title = `High Impact (Red Folder)${isPassed ? ' · Concluded' : ''}`;
  } else if (norm.includes('medium') || norm.includes('med') || norm === 'orange') {
    folderColor = 'fill-text-muted text-text-secondary';
    labelText = 'Medium';
    labelColor = 'text-text-secondary bg-bg-elevated border-border-subtle';
    title = `Medium Impact (Orange Folder)${isPassed ? ' · Concluded' : ''}`;
  } else if (norm.includes('low') || norm === 'yellow') {
    folderColor = 'fill-text-muted text-text-secondary';
    labelText = 'Low';
    labelColor = 'text-text-secondary bg-bg-elevated border-border-subtle';
    title = `Low Impact (Yellow Folder)${isPassed ? ' · Concluded' : ''}`;
  }

  const iconSizes = {
    sm: 'w-3.5 h-3.5',
    md: 'w-4 h-4',
    lg: 'w-5 h-5',
  };

  return (
    <div
      className={`inline-flex items-center gap-1.5 shrink-0 ${isPassed ? 'opacity-50' : 'opacity-100'}`}
      title={title}
    >
      <Folder className={`${iconSizes[size]} ${folderColor}`} strokeWidth={1.5} />
      {showLabel && (
        <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-md border ${labelColor}`}>
          {labelText}
        </span>
      )}
    </div>
  );
};

export const NewsCalendarView: React.FC<NewsCalendarViewProps> = ({
  onOpenNewTradeWithContext,
}) => {
  const userTimezone = useUserTimezone();
  const [events, setEvents] = useState<ForexNewsEvent[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [, setLastUpdated] = useState<string | null>(null);
  const [, setIsCached] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [currentTime, setCurrentTime] = useState<Date>(new Date());

  // Filter states
  // Default to 'TODAY' (One day at a time, hiding past days from earlier in the week)
  const [selectedDay, setSelectedDay] = useState<string>('TODAY');
  const [selectedImpacts, setSelectedImpacts] = useState<string[]>(['High', 'Medium', 'Low', 'Holiday']);
  const [selectedCurrencies, setSelectedCurrencies] = useState<string[]>([]);
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Ticking clock for countdown accuracy
  useEffect(() => {
    const timer = setInterval(() => setCurrentTime(new Date()), 10000);
    return () => clearInterval(timer);
  }, []);

  // Fetch news from /api/news
  const fetchNews = useCallback(async (force: boolean = false) => {
    if (force) {
      setIsRefreshing(true);
    } else {
      setIsLoading(true);
    }
    setErrorMsg(null);

    try {
      if (!force) {
        const localCache = localStorage.getItem('apex_news_cache');
        const localTimestamp = localStorage.getItem('apex_news_timestamp');
        if (localCache && localTimestamp) {
          const age = Date.now() - parseInt(localTimestamp, 10);
          if (age < 15 * 60 * 1000) {
            const parsed = JSON.parse(localCache);
            if (Array.isArray(parsed) && parsed.length > 0) {
              setEvents(parsed);
              setLastUpdated(new Date(parseInt(localTimestamp, 10)).toISOString());
              setIsCached(true);
              setIsLoading(false);
              return;
            }
          }
        }
      }

      const url = force ? '/api/news?refresh=true' : '/api/news';
      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP Error ${res.status}`);
      const data: NewsCalendarResponse = await res.json();

      if (data.events && Array.isArray(data.events)) {
        setEvents(data.events);
        setLastUpdated(data.lastUpdated);
        setIsCached(data.cached);

        try {
          localStorage.setItem('apex_news_cache', JSON.stringify(data.events));
          localStorage.setItem('apex_news_timestamp', String(Date.now()));
        } catch {
          // ignore
        }
      } else {
        throw new Error('Invalid data payload from calendar feed');
      }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      console.error('Failed to load economic calendar:', message);
      setErrorMsg(message || 'Failed to load economic calendar.');
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      void fetchNews();
    }, 0);
    return () => clearTimeout(timer);
  }, [fetchNews]);

  // Calculate local date string YYYY-MM-DD in user operational timezone
  const formatLocalDateKey = useCallback(
    (d: Date) => getDateStrInTimezone(d, userTimezone),
    [userTimezone]
  );

  const todayStr = useMemo(
    () => formatLocalDateKey(currentTime),
    [currentTime, formatLocalDateKey]
  );
  const tomorrowStr = useMemo(() => {
    const tm = new Date(currentTime.getTime() + 86400000);
    return formatLocalDateKey(tm);
  }, [currentTime, formatLocalDateKey]);

  const getEventDateKey = useCallback(
    (dateStr: string) => {
      try {
        return getDateStrInTimezone(dateStr, userTimezone) || 'Unknown';
      } catch {
        return 'Unknown';
      }
    },
    [userTimezone]
  );

  // Distinct day categorization (Past vs Today vs Upcoming)
  const { todayItem, tomorrowItem, otherUpcomingDates } = useMemo(() => {
    const map = new Map<string, { dateStr: string; label: string; count: number; isPast: boolean; isToday: boolean; isTomorrow: boolean }>();
    events.forEach((ev) => {
      const key = getEventDateKey(ev.date);
      if (key === 'Unknown') return;
      const d = new Date(ev.date);
      const isPast = key < todayStr;
      const isToday = key === todayStr;
      const isTomorrow = key === tomorrowStr;

      if (!map.has(key)) {
        const label = d.toLocaleDateString('en-US', {
          timeZone: userTimezone,
          weekday: 'short',
          month: 'short',
          day: 'numeric',
        });
        map.set(key, { dateStr: key, label, count: 1, isPast, isToday, isTomorrow });
      } else {
        map.get(key)!.count += 1;
      }
    });

    const all = Array.from(map.values()).sort((a, b) => a.dateStr.localeCompare(b.dateStr));
    const past = all.filter((d) => d.isPast);
    const upcoming = all.filter((d) => !d.isPast);
    const today = all.find((d) => d.isToday) || null;
    const tomorrow = all.find((d) => d.isTomorrow) || null;
    const otherUpcoming = upcoming.filter((d) => !d.isToday && !d.isTomorrow);

    return {
      allDates: all,
      pastDates: past,
      upcomingDates: upcoming,
      todayItem: today,
      tomorrowItem: tomorrow,
      otherUpcomingDates: otherUpcoming,
    };
  }, [events, todayStr, tomorrowStr, getEventDateKey, userTimezone]);

  // Active / Upcoming releases count (excluding past days)
  const activeEventsCount = useMemo(() => {
    return events.filter((ev) => getEventDateKey(ev.date) >= todayStr).length;
  }, [events, todayStr, getEventDateKey]);

  // High Impact count for active releases
  const activeHighImpactCount = useMemo(() => {
    return events.filter((e) => e.impact === 'High' && getEventDateKey(e.date) >= todayStr).length;
  }, [events, todayStr, getEventDateKey]);

  // Next upcoming high impact event
  const nextHighImpactEvent = useMemo(() => {
    const nowMs = currentTime.getTime();
    const upcoming = events
      .filter((e) => e.impact === 'High')
      .map((e) => ({ ...e, eventTimeMs: new Date(e.date).getTime() }))
      .filter((e) => !isNaN(e.eventTimeMs) && e.eventTimeMs > nowMs)
      .sort((a, b) => a.eventTimeMs - b.eventTimeMs);

    return upcoming[0] || null;
  }, [events, currentTime]);

  // Imminent risk event (within 4 hours)
  const imminentRiskEvent = useMemo(() => {
    if (!nextHighImpactEvent) return null;
    const diffMs = new Date(nextHighImpactEvent.date).getTime() - currentTime.getTime();
    if (diffMs > 0 && diffMs <= 4 * 60 * 60 * 1000) {
      return nextHighImpactEvent;
    }
    return null;
  }, [nextHighImpactEvent, currentTime]);

  // Filtered Events
  const filteredEvents = useMemo(() => {
    return events.filter((ev) => {
      // Impact filter
      if (selectedImpacts.length > 0 && !selectedImpacts.includes(ev.impact)) {
        return false;
      }

      // Currency filter
      if (selectedCurrencies.length > 0 && !selectedCurrencies.includes(ev.country)) {
        return false;
      }

      const evDateKey = getEventDateKey(ev.date);

      // Day filter: show one day at a time, hiding past days from earlier in the week
      if (selectedDay === 'TODAY') {
        if (evDateKey !== todayStr) return false;
      } else if (selectedDay === 'TOMORROW') {
        if (evDateKey !== tomorrowStr) return false;
      } else if (selectedDay === 'ALL') {
        if (evDateKey < todayStr) return false;
      } else {
        if (evDateKey !== selectedDay) return false;
      }

      // Search query
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchesTitle = ev.title.toLowerCase().includes(q);
        const matchesCountry = ev.country.toLowerCase().includes(q);
        if (!matchesTitle && !matchesCountry) return false;
      }

      return true;
    });
  }, [
    events,
    selectedImpacts,
    selectedCurrencies,
    selectedDay,
    searchQuery,
    todayStr,
    tomorrowStr,
    getEventDateKey,
  ]);

  // Group filtered events by Day and sort them chronologically
  const { allSortedGroups } = useMemo(() => {
    const groups: Record<string, { label: string; dateKey: string; date: Date; items: ForexNewsEvent[] }> = {};

    filteredEvents.forEach((ev) => {
      const dateKey = getEventDateKey(ev.date);
      if (dateKey === 'Unknown') return;

      if (!groups[dateKey]) {
        const d = new Date(ev.date);
        groups[dateKey] = {
          dateKey,
          label: isNaN(d.getTime())
            ? 'Other'
            : d.toLocaleDateString('en-US', {
                timeZone: userTimezone,
                weekday: 'long',
                month: 'short',
                day: 'numeric',
                year: 'numeric',
              }),
          date: d,
          items: [],
        };
      }
      groups[dateKey].items.push(ev);
    });

    const allSorted = Object.values(groups).sort((a, b) => a.dateKey.localeCompare(b.dateKey));
    // Sort items within each day chronologically by time
    allSorted.forEach((g) => {
      g.items.sort((a, b) => {
        const tA = new Date(a.date).getTime();
        const tB = new Date(b.date).getTime();
        if (isNaN(tA) && isNaN(tB)) return 0;
        if (isNaN(tA)) return 1;
        if (isNaN(tB)) return -1;
        return tA - tB;
      });
    });

    const past = allSorted.filter((g) => g.dateKey < todayStr);
    const upcoming = allSorted.filter((g) => g.dateKey >= todayStr);

    return { allSortedGroups: allSorted, pastGroups: past, upcomingGroups: upcoming };
  }, [filteredEvents, todayStr, getEventDateKey, userTimezone]);

  // Final displayed day groups (showing only one day at a time)
  const displayedGroups = useMemo(() => {
    if (selectedDay === 'TODAY') {
      return allSortedGroups.filter((g) => g.dateKey === todayStr);
    }
    if (selectedDay === 'TOMORROW') {
      return allSortedGroups.filter((g) => g.dateKey === tomorrowStr);
    }
    if (selectedDay === 'ALL') {
      return allSortedGroups.filter((g) => g.dateKey >= todayStr);
    }
    return allSortedGroups.filter((g) => g.dateKey === selectedDay);
  }, [selectedDay, allSortedGroups, todayStr, tomorrowStr]);

  // Helper for relative time countdown & status
  const getEventTimeStatus = (dateStr: string) => {
    const evTime = new Date(dateStr).getTime();
    if (isNaN(evTime)) return { status: 'passed', label: '—', isPassed: true };

    const diffMs = evTime - currentTime.getTime();
    const diffSec = Math.floor(diffMs / 1000);
    const diffMin = Math.floor(diffSec / 60);
    const diffHours = Math.floor(diffMin / 60);

    if (diffMs < -15 * 60 * 1000) {
      return { status: 'passed', label: 'Completed', isPassed: true };
    }
    if (diffMs < 0) {
      return { status: 'releasing', label: 'Released', isPassed: true };
    }
    if (diffMin <= 15) {
      return { status: 'imminent', label: `In ${diffMin}m`, isPassed: false };
    }
    if (diffHours < 1) {
      return { status: 'soon', label: `In ${diffMin}m`, isPassed: false };
    }
    if (diffHours < 24) {
      const remMin = diffMin % 60;
      return {
        status: 'upcoming_today',
        label: `In ${diffHours}h${remMin > 0 ? ` ${remMin}m` : ''}`,
        isPassed: false,
      };
    }
    const days = Math.floor(diffHours / 24);
    return { status: 'future', label: `In ${days}d`, isPassed: false };
  };

  const toggleImpact = (impact: string) => {
    setSelectedImpacts((prev) =>
      prev.includes(impact) ? prev.filter((i) => i !== impact) : [...prev, impact]
    );
  };

  const toggleCurrency = (currency: string) => {
    setSelectedCurrencies((prev) =>
      prev.includes(currency) ? prev.filter((c) => c !== currency) : [...prev, currency]
    );
  };

  return (
    <div className="space-y-6">
      {/* KPI Cards: Active Releases Overview */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        {/* Total Active Releases */}
        <div className="bg-bg-surface border border-border-subtle p-4 rounded-lg">
          <div className="flex items-center justify-between text-[11px] text-text-muted uppercase tracking-[0.06em] font-medium">
            <span>Upcoming Releases</span>
            <Calendar className="w-4 h-4 text-text-secondary" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-bold font-mono tabular-nums text-text-primary">{activeEventsCount}</span>
            <span className="text-xs text-text-secondary">From today forward</span>
          </div>
        </div>

        {/* High Impact Alert with Red Folder */}
        <div className="bg-bg-surface border border-rose-500/20 bg-rose-500/[0.02] p-4 rounded-lg">
          <div className="flex items-center justify-between text-[11px] text-rose-300 uppercase tracking-[0.06em] font-medium">
            <span>High Impact Releases</span>
            <Folder className="w-4 h-4 fill-text-muted text-text-secondary" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-bold font-mono tabular-nums text-rose-300">{activeHighImpactCount}</span>
            <span className="text-xs text-text-secondary">Red folder releases</span>
          </div>
        </div>

        {/* Next High Impact Event Countdown */}
        <div className="bg-bg-surface border border-border-subtle p-4 rounded-lg lg:col-span-2">
          <div className="flex items-center justify-between text-xs text-text-secondary font-medium">
            <span className="flex items-center gap-1.5">
              <Flame className="w-3.5 h-3.5 text-amber-400" />
              <span>Next High Impact Event</span>
            </span>
            {nextHighImpactEvent && (
              <span className="font-mono text-xs px-2 py-0.5 rounded-md bg-rose-500/10 text-rose-300 border border-rose-500/20 font-semibold flex items-center gap-1">
                <Folder className="w-3 h-3 fill-text-muted text-text-secondary" />
                {nextHighImpactEvent.country}
              </span>
            )}
          </div>
          {nextHighImpactEvent ? (
            <div className="mt-2 flex flex-col sm:flex-row sm:items-baseline justify-between gap-1">
              <div className="truncate font-semibold text-sm text-text-primary max-w-[280px] sm:max-w-none">
                {nextHighImpactEvent.title}
              </div>
              <div className="font-mono tabular-nums text-xs font-semibold text-text-secondary flex items-center gap-1 shrink-0">
                <Clock className="w-3.5 h-3.5" />
                <span>{getEventTimeStatus(nextHighImpactEvent.date).label}</span>
                <span className="text-text-muted text-[11px] font-normal">
                  ({new Date(nextHighImpactEvent.date).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })})
                </span>
              </div>
            </div>
          ) : (
            <div className="mt-2 text-xs text-text-secondary">No further high-impact events scheduled this week.</div>
          )}
        </div>
      </div>

      {/* Immediate Risk Alert Banner */}
      {imminentRiskEvent && (
        <div className="bg-rose-500/5 border border-rose-500/20 p-4 rounded-lg flex items-start gap-3.5">
          <AlertTriangle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <h4 className="text-xs font-bold text-rose-300 uppercase tracking-[0.06em] flex items-center gap-2">
              <Folder className="w-4 h-4 fill-text-muted text-text-secondary" />
              <span>High Volatility Event Approaching</span>
              <span className="text-[10px] bg-rose-500/10 text-rose-300 px-1.5 py-0.5 rounded-md font-mono">
                {getEventTimeStatus(imminentRiskEvent.date).label}
              </span>
            </h4>
            <p className="text-xs text-text-secondary leading-relaxed">
              <strong>{imminentRiskEvent.country}</strong> {imminentRiskEvent.title} is scheduled at{' '}
              <strong className="underline font-mono tabular-nums">
                {new Date(imminentRiskEvent.date).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
              </strong>
              . Volatility expected across{' '}
              <span className="font-mono font-semibold">{imminentRiskEvent.country}</span> currency pairs.
              Consider tightening risk or waiting for release.
            </p>
          </div>
        </div>
      )}

      {/* Filter Toolbar with Forex Factory Folder Badges */}
      <div className="bg-bg-surface border border-border-subtle p-4 rounded-lg space-y-4">
        {/* Row 1: Search & Quick Actions */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-text-secondary absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search release (e.g. CPI, Non-Farm, Powell, GDP)..."
              className="w-full bg-bg-canvas border border-border-subtle focus:border-border-strong rounded-md pl-9 pr-3 py-1.5 text-xs text-text-primary placeholder:text-text-muted focus:outline-none transition-colors"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-text-secondary hover:text-text-primary text-xs cursor-pointer"
              >
                ✕
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              onClick={() => {
                setSelectedImpacts(['High']);
              }}
              className={`text-xs px-3 py-1.5 rounded-md font-medium transition-colors cursor-pointer border flex items-center gap-1.5 ${
                selectedImpacts.length === 1 && selectedImpacts[0] === 'High'
                  ? 'bg-rose-500/10 text-rose-300 border-rose-500/20 font-semibold'
                  : 'bg-bg-elevated text-text-secondary hover:text-text-primary hover:bg-bg-elevated border-border-subtle'
              }`}
            >
              <Folder className="w-3.5 h-3.5 fill-text-muted text-text-secondary" />
              <span>Red Folder Only</span>
            </button>

            <button
              onClick={() => {
                setSelectedImpacts(['High', 'Medium', 'Low', 'Holiday']);
                setSelectedCurrencies([]);
                setSelectedDay('TODAY');
                setSearchQuery('');
              }}
              className="text-xs px-3 py-1.5 rounded-md font-medium text-text-secondary hover:text-text-primary bg-bg-surface hover:bg-bg-elevated border border-border-subtle transition-colors cursor-pointer"
            >
              Reset
            </button>

            <div
              className="flex items-center gap-1.5 text-xs text-text-secondary font-mono tabular-nums bg-bg-surface px-2.5 py-1.5 rounded-md border border-border-subtle"
              title={`Operational Timezone: ${userTimezone}. Configure in Profile.`}
            >
              <Clock className="w-3.5 h-3.5 text-text-secondary" />
              <span>{getTimezoneLabel(userTimezone)}</span>
            </div>

            <button
              onClick={() => fetchNews(true)}
              disabled={isRefreshing}
              className="flex items-center gap-1.5 bg-bg-surface hover:bg-bg-elevated disabled:opacity-50 border border-border-subtle hover:border-border-strong text-text-primary text-xs font-medium px-3 py-1.5 rounded-md transition-colors cursor-pointer"
              title="Refresh news from Forex Factory"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin text-text-secondary' : 'text-text-secondary'}`} />
              <span>{isRefreshing ? 'Syncing...' : 'Refresh'}</span>
            </button>
          </div>
        </div>

        {/* Row 2: Day Selection (One Day at a Time - Past Days Hidden) */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 text-xs">
          <span className="text-[11px] font-semibold text-text-muted uppercase tracking-[0.06em] mr-1 shrink-0 flex items-center gap-1">
            <Calendar className="w-3.5 h-3.5" /> Schedule:
          </span>

          {/* Today Button (Default) */}
          {todayItem ? (
            <button
              onClick={() => setSelectedDay('TODAY')}
              className={`px-3 py-1 rounded-md text-xs font-medium whitespace-nowrap transition-colors cursor-pointer flex items-center gap-1.5 ${
                selectedDay === 'TODAY'
                  ? 'bg-bg-elevated text-text-primary border border-border-strong font-semibold'
                  : 'text-text-secondary hover:text-text-primary hover:bg-bg-elevated border border-border-subtle'
              }`}
            >
              <span>Today</span>
              <span
                className={`text-[10px] font-mono px-1.5 py-0.2 rounded ${
                  selectedDay === 'TODAY' ? 'bg-bg-elevated text-text-primary' : 'bg-bg-elevated text-text-secondary'
                }`}
              >
                {todayItem.count}
              </span>
            </button>
          ) : (
            <button
              onClick={() => setSelectedDay('TODAY')}
              className={`px-3 py-1 rounded-md text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                selectedDay === 'TODAY'
                  ? 'bg-bg-elevated text-text-primary border border-border-strong font-semibold'
                  : 'text-text-secondary hover:text-text-primary hover:bg-bg-elevated'
              }`}
            >
              Today
            </button>
          )}

          {/* Tomorrow Button */}
          {tomorrowItem && (
            <button
              onClick={() => setSelectedDay('TOMORROW')}
              className={`px-3 py-1 rounded-md text-xs font-medium whitespace-nowrap transition-colors cursor-pointer flex items-center gap-1.5 ${
                selectedDay === 'TOMORROW'
                  ? 'bg-bg-elevated text-text-primary border border-border-strong font-semibold'
                  : 'text-text-secondary hover:text-text-primary hover:bg-bg-elevated'
              }`}
            >
              <span>Tomorrow</span>
              <span
                className={`text-[10px] font-mono px-1.5 py-0.2 rounded ${
                  selectedDay === 'TOMORROW' ? 'bg-bg-elevated text-text-primary' : 'bg-bg-elevated text-text-muted'
                }`}
              >
                {tomorrowItem.count}
              </span>
            </button>
          )}

          {otherUpcomingDates.length > 0 && (
            <div className="h-4 w-px bg-bg-elevated mx-1 shrink-0" />
          )}

          {/* Other Upcoming Days of the Week (One at a time) */}
          {otherUpcomingDates.map((item) => {
            const isSelected = selectedDay === item.dateStr;
            return (
              <button
                key={item.dateStr}
                onClick={() => setSelectedDay(item.dateStr)}
                className={`px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap transition-colors cursor-pointer flex items-center gap-1.5 ${
                  isSelected
                    ? 'bg-bg-elevated text-text-primary border border-border-subtle font-semibold'
                    : 'text-text-secondary hover:text-text-primary hover:bg-bg-elevated'
                }`}
                title={`View ${item.label}`}
              >
                <span>{item.label}</span>
                <span className={`text-[10px] font-mono ${isSelected ? 'text-text-primary' : 'text-text-muted'}`}>
                  ({item.count})
                </span>
              </button>
            );
          })}
        </div>

        {/* Row 3: Forex Factory Folder Impact Toggles & Currency Chips */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1 border-t border-border-subtle">
          {/* Forex Factory Folder Impact Toggles */}
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-[11px] font-medium text-text-muted uppercase tracking-[0.06em] mr-1">
              Impact:
            </span>

            {/* Red Folder */}
            <button
              onClick={() => toggleImpact('High')}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs transition-colors cursor-pointer border ${
                selectedImpacts.includes('High')
                  ? 'bg-rose-500/10 text-rose-300 border-rose-500/20 font-semibold'
                  : 'bg-bg-elevated text-text-muted border-border-subtle opacity-50'
              }`}
              title="High Impact"
            >
              <Folder className="w-3.5 h-3.5 fill-text-muted text-text-secondary" />
              <span>Red Folder</span>
            </button>

            {/* Orange Folder */}
            <button
              onClick={() => toggleImpact('Medium')}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs transition-colors cursor-pointer border ${
                selectedImpacts.includes('Medium')
                  ? 'bg-bg-elevated text-text-secondary border-border-strong font-semibold'
                  : 'bg-bg-elevated text-text-muted border-border-subtle opacity-50'
              }`}
              title="Medium Impact"
            >
              <Folder className="w-3.5 h-3.5 fill-text-muted text-text-secondary" />
              <span>Orange</span>
            </button>

            {/* Yellow Folder */}
            <button
              onClick={() => toggleImpact('Low')}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs transition-colors cursor-pointer border ${
                selectedImpacts.includes('Low')
                  ? 'bg-bg-elevated text-text-secondary border-border-strong font-semibold'
                  : 'bg-bg-elevated text-text-muted border-border-subtle opacity-50'
              }`}
              title="Low Impact"
            >
              <Folder className="w-3.5 h-3.5 fill-text-muted text-text-secondary" />
              <span>Yellow</span>
            </button>

            {/* Gray Folder */}
            <button
              onClick={() => toggleImpact('Holiday')}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs transition-colors cursor-pointer border ${
                selectedImpacts.includes('Holiday')
                  ? 'bg-bg-elevated text-text-secondary border-border-strong'
                  : 'bg-bg-elevated text-text-muted border-border-subtle opacity-50'
              }`}
              title="Non-Economic / Bank Holiday"
            >
              <Folder className="w-3.5 h-3.5 fill-text-muted text-text-secondary" />
              <span>Gray</span>
            </button>
          </div>

          {/* Currency Filter Chips */}
          <div className="flex items-center gap-1 flex-wrap">
            <span className="text-[11px] font-medium text-text-muted uppercase tracking-[0.06em] mr-1">
              Currency:
            </span>
            <button
              onClick={() => setSelectedCurrencies([])}
              className={`px-2 py-0.5 rounded-md text-[11px] font-mono transition-colors cursor-pointer ${
                selectedCurrencies.length === 0
                  ? 'bg-bg-elevated text-text-primary border border-border-strong font-semibold'
                  : 'text-text-secondary hover:text-text-primary hover:bg-bg-elevated'
              }`}
            >
              ALL
            </button>
            {MAJOR_CURRENCIES.map((cur) => {
              const isSelected = selectedCurrencies.includes(cur);
              return (
                <button
                  key={cur}
                  onClick={() => toggleCurrency(cur)}
                  className={`px-2 py-0.5 rounded-md text-[11px] font-mono transition-colors cursor-pointer border ${
                    isSelected
                      ? 'bg-bg-elevated text-text-primary border-border-strong font-bold'
                      : 'bg-bg-elevated text-text-secondary hover:text-text-primary border-border-subtle'
                  }`}
                >
                  {cur}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Main Calendar Events List */}
      {isLoading ? (
        <div className="bg-bg-surface border border-border-subtle rounded-lg p-12 text-center space-y-3">
          <RefreshCw className="w-6 h-6 text-text-secondary animate-spin mx-auto" />
          <p className="text-xs text-text-secondary font-mono">Fetching Forex Factory calendar feed...</p>
        </div>
      ) : errorMsg && events.length === 0 ? (
        <div className="bg-bg-surface border border-rose-500/20 rounded-lg p-8 text-center space-y-3">
          <AlertTriangle className="w-8 h-8 text-rose-400 mx-auto" />
          <p className="text-sm font-semibold text-rose-300">{errorMsg}</p>
          <button
            onClick={() => fetchNews(true)}
            className="text-xs bg-accent hover:opacity-90 text-accent-foreground px-4 py-2 rounded-md font-medium cursor-pointer transition-opacity"
          >
            Retry Loading Calendar
          </button>
        </div>
      ) : displayedGroups.length === 0 ? (
        <div className="bg-bg-surface border border-border-subtle rounded-lg p-12 text-center space-y-2">
          <Filter className="w-6 h-6 text-text-muted mx-auto" />
          <p className="text-sm font-semibold text-text-secondary">No economic events match your active filters</p>
          <p className="text-xs text-text-muted">Try adjusting your impact level, currency filters, or day selector.</p>
          <button
            onClick={() => {
              setSelectedImpacts(['High', 'Medium', 'Low', 'Holiday']);
              setSelectedCurrencies([]);
              setSelectedDay('TODAY');
              setSearchQuery('');
            }}
            className="text-xs text-text-secondary hover:text-text-secondary underline mt-2 cursor-pointer inline-block"
          >
            Reset all filters
          </button>
        </div>
      ) : (
        <div className="space-y-6">
          {displayedGroups.map((group) => {
            const isToday = group.dateKey === todayStr;
            const isTomorrow = group.dateKey === tomorrowStr;
            const isPast = group.dateKey < todayStr;

            // Index of first upcoming event today
            const firstUpcomingIdx = isToday
              ? group.items.findIndex((e) => {
                  const t = new Date(e.date).getTime();
                  return !isNaN(t) && t >= currentTime.getTime();
                })
              : -1;

            return (
              <div key={group.dateKey} className="space-y-1">
                {/* Date Header Strip */}
                <div
                  className={`flex items-center justify-between px-3 py-2 bg-bg-surface border-b border-border-subtle rounded-t-lg sticky top-[57px] z-20 ${
                    isPast ? 'opacity-70' : 'opacity-100'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <span className="text-xs font-bold text-text-primary tracking-wide font-mono tabular-nums">
                      {group.label}
                    </span>
                    {isToday && (
                      <span className="text-[10px] font-mono px-2 py-0.5 rounded-md bg-bg-elevated text-text-secondary border border-border-subtle font-bold">
                        TODAY
                      </span>
                    )}
                    {isTomorrow && (
                      <span className="text-[10px] font-mono px-2 py-0.5 rounded-md bg-bg-elevated text-text-secondary border border-border-subtle">
                        TOMORROW
                      </span>
                    )}
                    {isPast && (
                      <span className="text-[10px] font-mono px-1.5 py-0.5 rounded-md bg-bg-elevated text-text-muted border border-border-subtle">
                        PASSED
                      </span>
                    )}
                  </div>
                  <span className="text-xs font-mono text-text-secondary">
                    {group.items.length} {group.items.length === 1 ? 'event' : 'events'}
                  </span>
                </div>

                {/* Table Header (Forex Factory Standard Layout) */}
                <div className="bg-bg-surface border border-border-subtle rounded-b-lg overflow-hidden">
                <div className="hidden sm:grid grid-cols-12 gap-3 px-4 py-2 text-[11px] font-mono uppercase tracking-[0.06em] text-text-muted bg-bg-elevated border-b border-border-subtle">
                    <div className="col-span-2 flex items-center gap-1">
                      <span>Time</span>
                      <span className="text-[10px] text-text-muted font-mono">({getTimezoneAbbr(userTimezone)})</span>
                    </div>
                    <div className="col-span-1">Currency</div>
                    <div className="col-span-1 text-center">Impact</div>
                    <div className="col-span-4">Event</div>
                    <div className="col-span-1 text-right">Actual</div>
                    <div className="col-span-1 text-right">Forecast</div>
                    <div className="col-span-1 text-right">Previous</div>
                    <div className="col-span-1 text-right">Action</div>
                  </div>

                  {/* Table of Events for this Day */}
                  <div className="divide-y divide-border-subtle">
                    {group.items.map((ev, idx) => {
                      const evDate = new Date(ev.date);
                      const evTimeMs = evDate.getTime();
                      const timeStr = !isNaN(evTimeMs)
                        ? getTimeStrInTimezone(evDate, userTimezone)
                        : 'All Day';

                      const isPassed = !isNaN(evTimeMs)
                        ? evTimeMs < currentTime.getTime()
                        : isPast;

                      const timeStatus = getEventTimeStatus(ev.date);
                      const isHighImpact = ev.impact === 'High';
                      const isImminent = !isPassed && (timeStatus.status === 'imminent' || timeStatus.status === 'releasing');
                      const isSoon = !isPassed && (timeStatus.status === 'soon' || timeStatus.status === 'upcoming_today');

                      // Today's timeline divider right above the first upcoming event
                      const showTimelineDivider = isToday && idx === firstUpcomingIdx && firstUpcomingIdx > 0;

                      return (
                        <React.Fragment key={ev.id || `${group.dateKey}-${idx}`}>
                          {showTimelineDivider && (
                            <div className="flex items-center gap-3 px-4 py-2 bg-bg-elevated border-y border-border-strong my-0.5">
                              <div className="flex items-center gap-2">
                                <span className="relative flex h-2 w-2">
                                  <span className="absolute inline-flex h-full w-full rounded-full bg-bg-elevated opacity-50" />
                                  <span className="relative inline-flex rounded-full h-2 w-2 bg-text-muted" />
                                </span>
                                <span className="text-[11px] font-mono tabular-nums font-bold text-text-secondary uppercase tracking-[0.06em]">
                                  Current Time: {getTimeStrInTimezone(currentTime, userTimezone, { withSeconds: true })} ({getTimezoneAbbr(userTimezone)})
                                </span>
                              </div>
                              <div className="h-px flex-1 bg-border-subtle" />
                              <span className="text-[10px] font-mono text-text-secondary uppercase">
                                Upcoming Releases Below ↓
                              </span>
                            </div>
                          )}

                          <div
                            className={`grid grid-cols-12 items-center p-3 sm:px-4 sm:py-2.5 gap-2 sm:gap-3 transition-colors ${
                              isPassed
                                ? 'opacity-60 hover:opacity-100 hover:bg-bg-elevated bg-bg-surface'
                                : isImminent && isHighImpact
                                ? 'bg-rose-500/[0.06] border-l-2 border-l-rose-500 opacity-100'
                                : isImminent
                                ? 'bg-bg-elevated border-l-2 border-l-border-strong opacity-100'
                                : 'hover:bg-bg-elevated bg-bg-surface border-l-2 border-l-transparent opacity-100'
                            }`}
                          >
                            {/* Time */}
                            <div className="col-span-3 sm:col-span-2 flex items-center gap-1.5 font-mono text-xs">
                              <Clock className={`w-3 h-3 hidden sm:inline shrink-0 ${isPassed ? 'text-text-muted' : 'text-text-secondary'}`} />
                              <span className={isPassed ? 'text-text-secondary font-normal' : 'text-text-primary font-semibold'}>
                                {timeStr}
                              </span>
                            </div>

                            {/* Currency */}
                            <div className="col-span-2 sm:col-span-1">
                              <span
                                className={`text-[11px] font-mono font-bold px-1.5 py-0.5 rounded-md border inline-block text-center ${
                                  isPassed
                                    ? 'bg-bg-elevated text-text-secondary border-border-subtle'
                                    : 'bg-bg-elevated text-text-primary border-border-subtle'
                                }`}
                              >
                                {ev.country}
                              </span>
                            </div>

                            {/* Impact Folder Icon (Forex Factory) */}
                            <div className="col-span-2 sm:col-span-1 flex items-center justify-center">
                              <ImpactFolder impact={ev.impact} size="md" isPassed={isPassed} />
                            </div>

                            {/* Event Title */}
                            <div className="col-span-5 sm:col-span-4 min-w-0 pr-1">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span
                                  className={`text-xs truncate transition-colors ${
                                    isPassed
                                      ? 'text-text-secondary font-normal hover:text-text-primary'
                                      : 'text-text-primary font-semibold'
                                  }`}
                                >
                                  {ev.title}
                                </span>
                                {isImminent && (
                                  <span className="text-[9px] font-mono px-1.5 py-0.5 rounded-md bg-rose-500/10 text-rose-300 font-bold shrink-0 border border-rose-500/20">
                                    {timeStatus.label}
                                  </span>
                                )}
                                {!isImminent && isSoon && (
                                  <span className="text-[9px] font-mono px-1.5 py-0.2 rounded bg-bg-elevated text-text-secondary font-medium shrink-0 border border-border-strong hidden md:inline">
                                    {timeStatus.label}
                                  </span>
                                )}
                              </div>
                            </div>

                            {/* Actual (Released or Pending) */}
                            <div className="hidden sm:block col-span-1 text-right font-mono text-xs">
                              {ev.actual ? (
                                <span className="font-bold text-text-primary">{ev.actual}</span>
                              ) : isPassed ? (
                                <span className="text-text-muted">—</span>
                              ) : (
                                <span className="text-text-muted font-mono text-[11px]">—</span>
                              )}
                            </div>

                            {/* Forecast */}
                            <div
                              className={`hidden sm:block col-span-1 text-right font-mono text-xs ${
                                isPassed ? 'text-text-muted' : 'text-text-secondary'
                              }`}
                            >
                              {ev.forecast || <span className="text-text-muted">—</span>}
                            </div>

                            {/* Previous */}
                            <div
                              className={`hidden sm:block col-span-1 text-right font-mono text-xs ${
                                isPassed ? 'text-text-muted' : 'text-text-secondary'
                              }`}
                            >
                              {ev.previous || <span className="text-text-muted">—</span>}
                            </div>

                            {/* Action */}
                            <div className="hidden sm:flex col-span-1 items-center justify-end">
                              {onOpenNewTradeWithContext && (
                                <button
                                  onClick={() => {
                                    onOpenNewTradeWithContext(
                                      `Traded around Forex Factory economic event: ${ev.title} (${ev.country})`
                                    );
                                  }}
                                  className="p-1 rounded text-text-muted hover:text-text-secondary hover:bg-bg-elevated transition-colors cursor-pointer"
                                  title={`Log trade related to ${ev.title}`}
                                >
                                  <Plus className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </div>
                        </React.Fragment>
                      );
                    })}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Attribution & Notice Footer */}
      <div className="p-4 bg-bg-surface border border-border-subtle rounded-lg flex flex-col sm:flex-row sm:items-center justify-between text-xs text-text-secondary gap-2">
        <div className="flex items-center gap-2">
          <Info className="w-4 h-4 text-text-secondary shrink-0" />
          <span>
            Data provided by{' '}
            <strong className="text-text-secondary">Forex Factory / Fair Economy Media</strong>. Cached locally to avoid rate limits.
          </span>
        </div>
        <div className="text-[11px] font-mono text-text-secondary">
          Source: nfs.faireconomy.media
        </div>
      </div>
    </div>
  );
};

