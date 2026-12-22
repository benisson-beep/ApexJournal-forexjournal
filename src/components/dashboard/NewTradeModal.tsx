'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { Direction, SessionType, Trade, TradeTag, TradingAccount } from '../../types/trade';
import { calculatePips, calculateRMultiple, calculateEstimatedPnl } from '../../lib/forex-math';
import {
  useUserTimezone,
  getDateStrInTimezone,
  getTimeStrInTimezone,
  parseLocalToUtcIso,
  getTimezoneAbbr,
} from '../../lib/timezone';
import { AlertCircle, Check, Plus, X, Wallet } from 'lucide-react';

interface NewTradeModalProps {
  isOpen: boolean;
  accountId: string;
  accounts?: TradingAccount[];
  onClose: () => void;
  onSaveTrade: (trade: Trade) => void;
  initialNotes?: string;
  editingTrade?: Trade | null;
}

const COMMON_TAGS: { name: string; type: 'SETUP' | 'MISTAKE' | 'CUSTOM' }[] = [
  { name: 'Liquidity Sweep', type: 'SETUP' },
  { name: 'Silver Bullet', type: 'SETUP' },
  { name: 'Order Block Retest', type: 'SETUP' },
  { name: 'Break & Retest', type: 'SETUP' },
  { name: 'FOMO Entry', type: 'MISTAKE' },
  { name: 'Chased Momentum', type: 'MISTAKE' },
  { name: 'Moved Stop Loss', type: 'MISTAKE' },
  { name: 'Overleveraged', type: 'MISTAKE' },
];

const createTagId = () => `tag-${Date.now()}-${Math.random()}`;

const EMPTY_ACCOUNTS: TradingAccount[] = [];

export const NewTradeModal: React.FC<NewTradeModalProps> = ({
  isOpen,
  accountId,
  accounts = EMPTY_ACCOUNTS,
  onClose,
  onSaveTrade,
  initialNotes,
  editingTrade,
}) => {
  const userTimezone = useUserTimezone();
  const tzAbbr = getTimezoneAbbr(userTimezone);

  const getInitialDate = useCallback(() => {
    return getDateStrInTimezone(new Date(), userTimezone);
  }, [userTimezone]);

  const getInitialTime = useCallback(() => {
    return getTimeStrInTimezone(new Date(), userTimezone);
  }, [userTimezone]);

  const [selectedAccId, setSelectedAccId] = useState<string>(accountId);
  const [symbol, setSymbol] = useState('');
  const [direction, setDirection] = useState<Direction>('BUY');
  const [lotSize, setLotSize] = useState<string>('');
  const [openPrice, setOpenPrice] = useState<string>('');
  const [closePrice, setClosePrice] = useState<string>('');
  const [stopLoss, setStopLoss] = useState<string>('');
  const [takeProfit, setTakeProfit] = useState<string>('');
  const [netPnl, setNetPnl] = useState<string>('');
  const [executionDate, setExecutionDate] = useState<string>(getInitialDate);
  const [executionTime, setExecutionTime] = useState<string>(getInitialTime);
  const [session, setSession] = useState<SessionType>('London');
  const [selectedTags, setSelectedTags] = useState<TradeTag[]>([]);
  const [customTags, setCustomTags] = useState<{ name: string; type: 'SETUP' | 'MISTAKE' | 'CUSTOM' }[]>([]);
  const [newTagInput, setNewTagInput] = useState('');
  const [newTagType, setNewTagType] = useState<'SETUP' | 'MISTAKE' | 'CUSTOM'>('SETUP');
  const [notes, setNotes] = useState('');
  const isInitialLoadRef = React.useRef(true);

  const resetForm = useCallback(() => {
    setSymbol('');
    setDirection('BUY');
    setLotSize('');
    setOpenPrice('');
    setClosePrice('');
    setStopLoss('');
    setTakeProfit('');
    setNetPnl('');
    setExecutionDate(getInitialDate());
    setExecutionTime(getInitialTime());
    setSession('London');
    setSelectedTags([]);
    setNotes('');
  }, [getInitialDate, getInitialTime]);

  // Populate form with editing trade or reset when modal opens
  useEffect(() => {
    if (!isOpen) return;
    const timer = setTimeout(() => {
      isInitialLoadRef.current = true;
      if (editingTrade) {
        if (editingTrade.accountId) {
          setSelectedAccId(editingTrade.accountId);
        } else if (accountId) {
          setSelectedAccId(accountId);
        }
        setSymbol(editingTrade.symbol);
        setDirection(editingTrade.direction);
        setLotSize(editingTrade.lotSize !== undefined ? String(editingTrade.lotSize) : '');
        setOpenPrice(editingTrade.openPrice !== undefined ? String(editingTrade.openPrice) : '');
        setClosePrice(editingTrade.closePrice !== undefined ? String(editingTrade.closePrice) : '');
        setStopLoss(editingTrade.stopLoss !== undefined ? String(editingTrade.stopLoss) : '');
        setTakeProfit(editingTrade.takeProfit !== undefined ? String(editingTrade.takeProfit) : '');
        setNetPnl(editingTrade.netPnl !== undefined ? String(editingTrade.netPnl) : '');
        setSession(editingTrade.session || 'London');
        setSelectedTags(editingTrade.tags || []);
        setNotes(editingTrade.notes || '');

        const timeStr = editingTrade.closeTime || editingTrade.openTime;
        if (timeStr) {
          const dStr = getDateStrInTimezone(timeStr, userTimezone);
          const tStr = getTimeStrInTimezone(timeStr, userTimezone);
          if (dStr) setExecutionDate(dStr);
          if (tStr) setExecutionTime(tStr);
        }
      } else {
        resetForm();
        if (accountId) {
          setSelectedAccId(accountId);
        } else if (accounts && accounts.length > 0) {
          setSelectedAccId(accounts[0].id);
        }
        if (initialNotes) {
          setNotes(initialNotes);
        }
      }
    }, 0);
    return () => clearTimeout(timer);
  }, [isOpen, editingTrade, accountId, accounts, initialNotes, resetForm, userTimezone]);

  const handleClose = () => {
    resetForm();
    onClose();
  };

  const numLotSize = parseFloat(lotSize) || 0;
  const numOpenPrice = parseFloat(openPrice) || 0;
  const numClosePrice = parseFloat(closePrice) || 0;
  const numStopLoss = stopLoss ? parseFloat(stopLoss) : undefined;
  const numTakeProfit = takeProfit ? parseFloat(takeProfit) : undefined;
  const numNetPnl = parseFloat(netPnl) || 0;

  // Auto-calculate Net P&L whenever open, close, volume, symbol or direction changes
  useEffect(() => {
    if (isInitialLoadRef.current) {
      isInitialLoadRef.current = false;
      return;
    }
    const timer = setTimeout(() => {
      const numLots = parseFloat(lotSize);
      const numOpen = parseFloat(openPrice);
      const numClose = parseFloat(closePrice);

      if (symbol && numLots > 0 && numOpen > 0 && numClose > 0) {
        const estimated = calculateEstimatedPnl(symbol, direction, numOpen, numClose, numLots);
        setNetPnl(String(estimated));
      }
    }, 0);
    return () => clearTimeout(timer);
  }, [symbol, direction, lotSize, openPrice, closePrice]);

  // Auto-recalculate pips and R-multiple live if prices exist
  const pips =
    symbol && numOpenPrice && numClosePrice
      ? calculatePips(symbol, direction, numOpenPrice, numClosePrice)
      : 0;
  const rMultiple =
    numOpenPrice && numClosePrice && numStopLoss
      ? calculateRMultiple(direction, numOpenPrice, numClosePrice, numStopLoss)
      : undefined;

  if (!isOpen) return null;

  const toggleTag = (tagTemplate: { name: string; type: 'SETUP' | 'MISTAKE' | 'CUSTOM' }) => {
    if (selectedTags.some((t) => t.name === tagTemplate.name)) {
      setSelectedTags(selectedTags.filter((t) => t.name !== tagTemplate.name));
    } else {
      setSelectedTags([
        ...selectedTags,
        { id: createTagId(), name: tagTemplate.name, type: tagTemplate.type },
      ]);
    }
  };

  const handleAddCustomTag = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const trimmed = newTagInput.trim();
    if (!trimmed) return;
    const allExisting = [...COMMON_TAGS, ...customTags];
    if (!allExisting.some((t) => t.name.toLowerCase() === trimmed.toLowerCase())) {
      setCustomTags((prev) => [...prev, { name: trimmed, type: newTagType }]);
    }
    if (!selectedTags.some((t) => t.name.toLowerCase() === trimmed.toLowerCase())) {
      setSelectedTags((prev) => [
        ...prev,
        { id: `tag-${Date.now()}-${Math.random()}`, name: trimmed, type: newTagType },
      ]);
    }
    setNewTagInput('');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    const closeIso = parseLocalToUtcIso(executionDate || getInitialDate(), executionTime || '12:00', userTimezone);
    const closeDate = new Date(closeIso);
    const openDate = new Date(closeDate.getTime() - 3600000 * 2);

    const targetAccountId = selectedAccId || editingTrade?.accountId || accountId;

    const savedTrade: Trade = {
      ...(editingTrade || {}),
      id: editingTrade?.id || `tr-${Date.now()}`,
      ticket: editingTrade?.ticket || String(Math.floor(10000000 + Math.random() * 90000000)),
      accountId: targetAccountId,
      symbol: (symbol || 'EURUSD').toUpperCase(),
      direction,
      lotSize: numLotSize || 1.0,
      openPrice: numOpenPrice,
      closePrice: numClosePrice,
      stopLoss: numStopLoss,
      takeProfit: numTakeProfit,
      pips,
      grossPnl: numNetPnl,
      commission: editingTrade?.commission ?? (-7 * (numLotSize || 1.0)),
      swap: editingTrade?.swap ?? 0,
      netPnl: numNetPnl,
      rMultiple,
      status: numNetPnl > 0 ? 'WIN' : numNetPnl < 0 ? 'LOSS' : 'BE',
      openTime: editingTrade?.openTime || openDate.toISOString(),
      closeTime: closeIso,
      session,
      tags: selectedTags,
      notes,
    };

    onSaveTrade(savedTrade);
    resetForm();
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
      <div className="bg-bg-elevated border border-border-subtle rounded-lg w-full max-w-xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        {/* Modal Header */}
        <div className="p-4 px-6 border-b border-border-subtle flex items-center justify-between bg-bg-surface">
          <div>
            <h3 className="font-semibold text-text-primary text-sm tracking-tight font-heading">
              {editingTrade ? `Edit Trade Execution (#${editingTrade.ticket})` : 'Log Manual Trade Execution'}
            </h3>
            <p className="text-[11px] text-text-secondary">
              {editingTrade ? 'Modify parameters, price levels, or retrospective notes' : 'Add an executed trade to your journal'}
            </p>
          </div>
          <button
            onClick={handleClose}
            className="text-text-secondary hover:text-text-primary p-1 rounded-md hover:bg-bg-elevated cursor-pointer"
          >
            <X className="w-4 h-4" strokeWidth={1.5} />
          </button>
        </div>

        {/* Modal Body */}
        <form onSubmit={handleSubmit} className="p-6 space-y-4 max-h-[80vh] overflow-y-auto">
          {/* Target Account Selector */}
          {accounts && accounts.length > 0 ? (
            <div>
              <label className="block text-[11px] font-medium text-text-secondary uppercase tracking-[0.06em] mb-1.5 flex items-center justify-between">
                <span className="flex items-center gap-1.5">
                  <Wallet className="w-3.5 h-3.5 text-text-secondary" />
                  Target Trading Account
                </span>
                <span className="text-[10px] text-text-muted lowercase">
                  trade will be logged to this account
                </span>
              </label>
              <select
                value={selectedAccId}
                onChange={(e) => setSelectedAccId(e.target.value)}
                className="w-full bg-bg-canvas border border-border-subtle rounded-md px-3 py-2 text-xs font-mono tabular-nums text-text-primary outline-none focus:border-border-strong cursor-pointer"
              >
                {accounts.map((acc) => (
                  <option key={acc.id} value={acc.id} className="bg-bg-elevated text-text-primary">
                    {acc.name} ({acc.broker || 'Broker'} · #{acc.accountNumber || acc.id.slice(0, 6)}) — Balance: ${(acc.currentBalance ?? 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </option>
                ))}
              </select>
            </div>
          ) : !accountId ? (
            <div className="bg-amber-500/10 border border-amber-500/25 rounded-md p-3 flex items-start gap-2.5 text-xs text-amber-300">
              <AlertCircle className="w-4 h-4 shrink-0 text-amber-400 mt-0.5" />
              <span>
                No active trading account selected. Please configure or select an account in the Accounts tab before logging executions.
              </span>
            </div>
          ) : null}
          {/* Symbol & Direction Toggle */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-[11px] font-medium text-text-secondary uppercase tracking-[0.06em] mb-1.5">
                Instrument
              </label>
              <input
                type="text"
                value={symbol}
                onChange={(e) => setSymbol(e.target.value.toUpperCase())}
                placeholder="e.g. EURUSD, XAUUSD, NAS100..."
                required
                className="w-full bg-bg-canvas border border-border-subtle rounded-md px-3 py-2 text-xs font-mono font-bold text-text-primary uppercase outline-none focus:border-border-strong placeholder:normal-case placeholder:font-sans placeholder:font-normal placeholder:text-text-muted"
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-text-secondary uppercase tracking-[0.06em] mb-1.5">
                Direction
              </label>
              <div className="grid grid-cols-2 gap-1.5 bg-bg-canvas p-1 rounded-md border border-border-subtle">
                <button
                  type="button"
                  onClick={() => setDirection('BUY')}
                  className={`py-1 text-xs font-semibold rounded-md border transition-colors cursor-pointer ${
                    direction === 'BUY'
                      ? 'bg-pnl-profit/10 text-pnl-profit border-pnl-profit/25 font-bold'
                      : 'text-text-secondary hover:text-text-primary'
                  }`}
                >
                  BUY / LONG
                </button>
                <button
                  type="button"
                  onClick={() => setDirection('SELL')}
                  className={`py-1 text-xs font-semibold rounded-md border transition-colors cursor-pointer ${
                    direction === 'SELL'
                      ? 'bg-pnl-loss/10 text-pnl-loss border-pnl-loss/25 font-bold'
                      : 'text-text-secondary hover:text-text-primary'
                  }`}
                >
                  SELL / SHORT
                </button>
              </div>
            </div>
          </div>

          {/* Lots, Date, Time & Session */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-[11px] font-medium text-text-secondary uppercase tracking-[0.06em] mb-1.5">
                Volume (Lots)
              </label>
              <input
                type="number"
                step="any"
                min="0.01"
                value={lotSize}
                onChange={(e) => setLotSize(e.target.value)}
                placeholder="e.g. 1.0"
                required
                className="w-full bg-bg-canvas border border-border-subtle rounded-md px-3 py-2 text-xs font-mono tabular-nums text-text-primary outline-none focus:border-border-strong placeholder:text-text-muted"
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-text-secondary uppercase tracking-[0.06em] mb-1.5 flex items-center justify-between">
                <span>Date</span>
                <span className="text-[10px] text-text-secondary font-mono font-normal">({tzAbbr})</span>
              </label>
              <input
                type="date"
                required
                value={executionDate}
                onChange={(e) => setExecutionDate(e.target.value)}
                className="w-full bg-bg-canvas border border-border-subtle rounded-md px-2.5 py-2 text-xs font-mono text-text-primary outline-none focus:border-border-strong cursor-pointer"
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-text-secondary uppercase tracking-[0.06em] mb-1.5 flex items-center justify-between">
                <span>Time</span>
                <span className="text-[10px] text-text-secondary font-mono font-normal">({tzAbbr})</span>
              </label>
              <input
                type="time"
                required
                value={executionTime}
                onChange={(e) => setExecutionTime(e.target.value)}
                className="w-full bg-bg-canvas border border-border-subtle rounded-md px-2.5 py-2 text-xs font-mono text-text-primary outline-none focus:border-border-strong cursor-pointer"
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-text-secondary uppercase tracking-[0.06em] mb-1.5">
                Session
              </label>
              <select
                value={session}
                onChange={(e) => setSession(e.target.value as SessionType)}
                className="w-full bg-bg-canvas border border-border-subtle rounded-md px-2.5 py-2 text-xs text-text-primary outline-none focus:border-border-strong cursor-pointer"
              >
                <option value="London">London</option>
                <option value="New York">New York</option>
                <option value="Asian">Asian</option>
                <option value="Overlap">Overlap</option>
              </select>
            </div>
          </div>

          {/* Price Entries: Open, Close, Stop Loss, Take Profit */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-[11px] font-medium text-text-muted uppercase tracking-[0.06em] mb-1">
                Open Price
              </label>
              <input
                type="number"
                step="any"
                value={openPrice}
                onChange={(e) => setOpenPrice(e.target.value)}
                placeholder="e.g. 1.08420"
                required
                className="w-full bg-bg-canvas border border-border-subtle rounded-md px-2.5 py-1.5 text-xs font-mono tabular-nums text-text-primary outline-none focus:border-border-strong placeholder:text-text-muted"
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-text-muted uppercase tracking-[0.06em] mb-1">
                Close Price
              </label>
              <input
                type="number"
                step="any"
                value={closePrice}
                onChange={(e) => setClosePrice(e.target.value)}
                placeholder="e.g. 1.08940"
                required
                className="w-full bg-bg-canvas border border-border-subtle rounded-md px-2.5 py-1.5 text-xs font-mono tabular-nums text-text-primary outline-none focus:border-border-strong placeholder:text-text-muted"
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-text-muted uppercase tracking-[0.06em] mb-1">
                Stop Loss
              </label>
              <input
                type="number"
                step="any"
                value={stopLoss}
                onChange={(e) => setStopLoss(e.target.value)}
                placeholder="Optional"
                className="w-full bg-bg-canvas border border-border-subtle rounded-md px-2.5 py-1.5 text-xs font-mono tabular-nums text-text-primary outline-none focus:border-border-strong placeholder:text-text-muted"
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-text-muted uppercase tracking-[0.06em] mb-1">
                Take Profit
              </label>
              <input
                type="number"
                step="any"
                value={takeProfit}
                onChange={(e) => setTakeProfit(e.target.value)}
                placeholder="Optional"
                className="w-full bg-bg-canvas border border-border-subtle rounded-md px-2.5 py-1.5 text-xs font-mono tabular-nums text-text-primary outline-none focus:border-border-strong placeholder:text-text-muted"
              />
            </div>
          </div>

          {/* Live Calculated Stats Strip */}
          <div className="bg-bg-surface border border-border-subtle p-3 rounded-lg flex items-center justify-around text-xs font-mono tabular-nums">
            <div>
              <span className="text-[11px] text-text-muted block font-sans uppercase tracking-[0.06em]">Pips</span>
              <span className={`font-semibold ${pips >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                {pips !== 0 ? (pips >= 0 ? `+${pips}` : pips) : '—'}
              </span>
            </div>
            <div className="h-6 w-px bg-bg-elevated" />
            <div>
              <span className="text-[11px] text-text-muted block font-sans uppercase tracking-[0.06em]">Realized R:R</span>
              <span className="font-semibold text-text-primary">
                {rMultiple !== undefined ? `${rMultiple > 0 ? '+' : ''}${rMultiple}R` : '—'}
              </span>
            </div>
            <div className="h-6 w-px bg-bg-elevated" />
            <div>
              <div className="flex items-center gap-1.5 mb-0.5 justify-end">
                <span className="text-[11px] text-text-muted block font-sans uppercase tracking-[0.06em]">Net P&L ($)</span>
                {netPnl !== '' && (
                  <span className="text-[9px] font-sans text-text-secondary bg-bg-elevated border border-border-subtle px-1 py-0.5 rounded-md font-medium">
                    Auto-calc
                  </span>
                )}
              </div>
              <input
                type="number"
                step="any"
                value={netPnl}
                onChange={(e) => setNetPnl(e.target.value)}
                placeholder="0.00"
                required
                className={`w-28 bg-transparent font-semibold text-xs border-b border-border-subtle outline-none text-right tabular-nums focus:border-border-strong ${
                  numNetPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'
                }`}
              />
            </div>
          </div>

          {/* Tags Selector (Setups & Psychology Mistakes) */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="block text-[11px] font-medium text-text-secondary uppercase tracking-[0.06em]">
                Setup & Psychology Tags
              </label>
              <span className="text-[10px] text-text-muted font-mono">Click to toggle</span>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {[...COMMON_TAGS, ...customTags].map((tag) => {
                const isSelected = selectedTags.some((t) => t.name === tag.name);
                return (
                  <button
                    key={tag.name}
                    type="button"
                    onClick={() => toggleTag(tag)}
                    className={`text-[11px] px-2.5 py-1 rounded-md transition-colors flex items-center gap-1.5 cursor-pointer ${
                      isSelected
                        ? tag.type === 'MISTAKE'
                          ? 'bg-rose-500/15 text-rose-300 border border-rose-500/30 font-medium'
                          : 'bg-bg-elevated text-text-primary border border-border-strong font-medium'
                        : 'bg-bg-canvas text-text-secondary border border-border-subtle hover:border-border-strong hover:text-text-primary'
                    }`}
                  >
                    {isSelected && <Check className="w-3 h-3 text-emerald-400" />}
                    {tag.name}
                  </button>
                );
              })}
            </div>

            {/* Custom Tag Creator Input */}
            <div className="flex items-center gap-2 pt-1">
              <div className="relative flex-1">
                <input
                  type="text"
                  value={newTagInput}
                  onChange={(e) => setNewTagInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddCustomTag();
                    }
                  }}
                  placeholder="Add custom tag (e.g. Fair Value Gap, Revenge Entry)..."
                  className="w-full bg-bg-canvas border border-border-subtle rounded-md px-3 py-1.5 text-xs text-text-primary outline-none focus:border-border-strong placeholder:text-text-muted"
                />
              </div>

              <select
                value={newTagType}
                onChange={(e) => setNewTagType(e.target.value as 'SETUP' | 'MISTAKE' | 'CUSTOM')}
                className="bg-bg-canvas border border-border-subtle rounded-md px-2.5 py-1.5 text-xs text-text-secondary outline-none cursor-pointer"
              >
                <option value="SETUP">Setup</option>
                <option value="MISTAKE">Mistake</option>
                <option value="CUSTOM">General</option>
              </select>

              <button
                type="button"
                onClick={() => handleAddCustomTag()}
                className="flex items-center gap-1 bg-bg-elevated hover:bg-bg-elevated border border-border-subtle text-text-primary text-xs font-medium px-3 py-1.5 rounded-md transition-colors cursor-pointer shrink-0"
              >
                <Plus className="w-3.5 h-3.5" strokeWidth={1.5} />
                <span>Add Tag</span>
              </button>
            </div>
          </div>

          {/* Notes */}
          <div>
            <label className="block text-[11px] font-medium text-text-secondary uppercase tracking-[0.06em] mb-1.5">
              Execution Notes / Trade Retrospective
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Why did you take this entry? Did you follow your trading rules?"
              className="w-full bg-bg-canvas border border-border-subtle rounded-md p-2.5 text-xs text-text-primary outline-none focus:border-border-strong resize-none placeholder:text-text-muted"
            />
          </div>

          {/* Modal Footer Actions */}
          <div className="pt-3 flex items-center justify-end gap-3 border-t border-border-subtle">
            <button
              type="button"
              onClick={handleClose}
              className="px-4 py-2 text-xs font-medium text-text-secondary hover:text-text-primary hover:bg-bg-elevated rounded-md transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!accountId && !editingTrade}
              className={`px-5 py-2 text-xs font-medium rounded-md transition-opacity ${
                !accountId && !editingTrade
                  ? 'bg-zinc-800 text-text-muted cursor-not-allowed border border-border-subtle'
                  : 'bg-accent hover:opacity-90 active:opacity-80 text-accent-foreground cursor-pointer'
              }`}
            >
              {editingTrade ? 'Update Trade' : 'Save to Journal'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
